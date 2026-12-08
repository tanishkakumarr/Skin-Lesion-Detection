
from pathlib import Path
import json

import numpy as np
import pandas as pd
import tensorflow as tf
# Keras and NumPy compatibility fix
from keras.src.backend.common.variables import Variable

def patched_array(self, dtype=None, copy=None):
    if copy is None:
        return np.asarray(self.value, dtype=dtype)
    return np.array(self.value, dtype=dtype, copy=copy)

Variable.__array__ = patched_array

from sklearn.model_selection import StratifiedGroupKFold
from sklearn.utils.class_weight import compute_class_weight
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    accuracy_score
)

from tensorflow.keras import layers, Model
from tensorflow.keras.applications import MobileNetV2
from tensorflow.keras.applications.mobilenet_v2 import preprocess_input


# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

SEED = 42
BATCH_SIZE = 24
IMAGE_SIZE = 224

PHASE1_EPOCHS = 12
PHASE2_EPOCHS = 20

tf.keras.utils.set_random_seed(SEED)

ROOT = Path(__file__).resolve().parents[1]

CSV = ROOT / "dataset" / "HAM10000_metadata.csv"
IMG = ROOT / "dataset" / "images"

OUT = ROOT / "backend" / "model"
OUT.mkdir(parents=True, exist_ok=True)

MODEL_PATH = OUT / "skin_lesion_mobilenetv2.keras"
CLASS_PATH = OUT / "class_names.json"

NAMES = ["BCC", "Melanoma", "Nevus"]

MAP = {
    "bcc": 0,
    "mel": 1,
    "nv": 2
}


# --------------------------------------------------
# IMAGE LOCATION
# --------------------------------------------------

def locate(image_id):
    for ext in (".jpg", ".jpeg", ".png"):
        path = IMG / f"{image_id}{ext}"

        if path.exists():
            return str(path)

    return None


# --------------------------------------------------
# IMAGE PREPROCESSING
# --------------------------------------------------

def prep(path, label):

    image = tf.io.read_file(path)

    image = tf.io.decode_image(
        image,
        channels=3,
        expand_animations=False
    )

    image.set_shape([None, None, 3])

    image = tf.image.resize(
        image,
        (IMAGE_SIZE, IMAGE_SIZE)
    )

    image = preprocess_input(
        tf.cast(image, tf.float32)
    )

    return image, label


# --------------------------------------------------
# DATASET CREATION
# --------------------------------------------------

def make_dataset(frame, shuffle=False):

    dataset = tf.data.Dataset.from_tensor_slices(
        (
            frame["path"].values,
            frame["label"].values.astype("int32")
        )
    )

    if shuffle:
        dataset = dataset.shuffle(
            buffer_size=len(frame),
            seed=SEED,
            reshuffle_each_iteration=True
        )

    dataset = dataset.map(
        prep,
        num_parallel_calls=tf.data.AUTOTUNE
    )

    dataset = dataset.batch(BATCH_SIZE)

    return dataset.prefetch(tf.data.AUTOTUNE)


# --------------------------------------------------
# GROUPED DATA SPLITTING
# --------------------------------------------------

def split_data(df):

    if "lesion_id" not in df.columns:
        raise ValueError(
            "lesion_id is missing from HAM10000 metadata. "
            "Cannot perform lesion-grouped splitting."
        )

    if df["lesion_id"].isna().any():
        raise ValueError(
            "Some lesion_id values are missing. "
            "Check the dataset metadata."
        )

    # First split: 80% development, 20% test.
    outer_split = StratifiedGroupKFold(
        n_splits=5,
        shuffle=True,
        random_state=SEED
    )

    development_idx, test_idx = next(
        outer_split.split(
            df,
            df["label"],
            groups=df["lesion_id"]
        )
    )

    development = df.iloc[development_idx].copy()
    test = df.iloc[test_idx].copy()

    # Second split: development into training and validation.
    inner_split = StratifiedGroupKFold(
        n_splits=5,
        shuffle=True,
        random_state=SEED
    )

    train_idx, val_idx = next(
        inner_split.split(
            development,
            development["label"],
            groups=development["lesion_id"]
        )
    )

    train = development.iloc[train_idx].copy()
    val = development.iloc[val_idx].copy()

    # Verify there is no lesion overlap.
    train_ids = set(train.lesion_id)
    val_ids = set(val.lesion_id)
    test_ids = set(test.lesion_id)

    assert not (train_ids & val_ids)
    assert not (train_ids & test_ids)
    assert not (val_ids & test_ids)

    return train, val, test


# --------------------------------------------------
# CLASS WEIGHTS
# --------------------------------------------------

def get_class_weights(train):

    weights = compute_class_weight(
        class_weight="balanced",
        classes=np.array([0, 1, 2]),
        y=train["label"].values
    )

    return {
        i: float(weight)
        for i, weight in enumerate(weights)
    }


# --------------------------------------------------
# MODEL CREATION
# --------------------------------------------------

def build_model():

    augmentation = tf.keras.Sequential(
        [
            layers.RandomFlip("horizontal"),
            layers.RandomRotation(0.08),
            layers.RandomZoom(0.10),
            layers.RandomContrast(0.10)
        ],
        name="data_augmentation"
    )

    base = MobileNetV2(
        input_shape=(IMAGE_SIZE, IMAGE_SIZE, 3),
        include_top=False,
        weights="imagenet"
    )

    base.trainable = False

    inputs = layers.Input(
        shape=(IMAGE_SIZE, IMAGE_SIZE, 3)
    )

    x = augmentation(inputs)

    x = base(
        x,
        training=False
    )

    x = layers.GlobalAveragePooling2D()(x)

    x = layers.Dropout(0.35)(x)

    outputs = layers.Dense(
        3,
        activation="softmax",
        name="predictions"
    )(x)

    model = Model(
        inputs,
        outputs
    )

    return model, base


# --------------------------------------------------
# CALLBACKS
# --------------------------------------------------

def get_callbacks():

    return [
        tf.keras.callbacks.EarlyStopping(
            monitor="val_loss",
            patience=4,
            restore_best_weights=True,
            verbose=1
        ),

        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss",
            factor=0.3,
            patience=2,
            min_lr=1e-7,
            verbose=1
        ),

        tf.keras.callbacks.ModelCheckpoint(
            filepath=str(MODEL_PATH),
            monitor="val_loss",
            save_best_only=True,
            verbose=1
        )
    ]


# --------------------------------------------------
# MAIN TRAINING
# --------------------------------------------------

def main():

    print("\nLoading HAM10000 dataset...")

    if not CSV.exists() or not IMG.exists():
        raise SystemExit(
            "Dataset not found. Expected:\n"
            "dataset/HAM10000_metadata.csv\n"
            "dataset/images/"
        )

    df = pd.read_csv(CSV)

    required = {
        "image_id",
        "dx",
        "lesion_id"
    }

    if not required.issubset(df.columns):
        raise SystemExit(
            "Metadata must contain image_id, dx and lesion_id."
        )

    # Select the three requested classes.
    df = df[df["dx"].isin(MAP)].copy()

    df["path"] = df["image_id"].map(locate)

    df = df.dropna(
        subset=["path", "lesion_id"]
    ).copy()

    df["label"] = df["dx"].map(MAP).astype("int32")

    if set(df["label"].unique()) != {0, 1, 2}:
        raise SystemExit(
            "Not all three classes were found."
        )

    print("\nAvailable image counts:")

    for name, label in zip(NAMES, range(3)):
        print(
            f"{name}: "
            f"{int((df.label == label).sum())}"
        )

    # Split by lesion, not individual image.
    train, val, test = split_data(df)

    print("\nDataset split:")

    print("Training images:", len(train))
    print("Validation images:", len(val))
    print("Testing images:", len(test))

    print(
        "\nTraining class counts:\n",
        train["label"].value_counts().sort_index()
    )

    print(
        "\nValidation class counts:\n",
        val["label"].value_counts().sort_index()
    )

    print(
        "\nTest class counts:\n",
        test["label"].value_counts().sort_index()
    )

    train_ds = make_dataset(
        train,
        shuffle=True
    )

    val_ds = make_dataset(val)

    test_ds = make_dataset(test)

    class_weights = get_class_weights(train)

    print("\nClass weights:", class_weights)

    # Build model.
    model, base = build_model()

    callbacks = get_callbacks()

    # --------------------------------------------------
    # PHASE 1: TRAIN CLASSIFICATION HEAD
    # --------------------------------------------------

    print("\nPHASE 1: Training classification head...")

    model.compile(
        optimizer=tf.keras.optimizers.Adam(
            learning_rate=0.001
        ),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"]
    )

    model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=PHASE1_EPOCHS,
        class_weight=class_weights,
        callbacks=callbacks
    )

    # --------------------------------------------------
    # PHASE 2: FINE-TUNE MOBILENETV2
    # --------------------------------------------------

    print("\nPHASE 2: Fine-tuning MobileNetV2...")

    base.trainable = True

    # Unfreeze only the final 40 layers.
    for layer in base.layers[:-40]:
        layer.trainable = False

    # Keep batch normalization layers frozen.
    for layer in base.layers:
        if isinstance(
            layer,
            tf.keras.layers.BatchNormalization
        ):
            layer.trainable = False

    model.compile(
        optimizer=tf.keras.optimizers.Adam(
            learning_rate=1e-5
        ),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"]
    )

    model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=PHASE2_EPOCHS,
        class_weight=class_weights,
        callbacks=callbacks
    )

    # --------------------------------------------------
    # LOAD BEST VALIDATION MODEL
    # --------------------------------------------------

    print("\nLoading best saved model...")

    best_model = tf.keras.models.load_model(
        MODEL_PATH
    )

    # --------------------------------------------------
    # FINAL TEST EVALUATION
    # --------------------------------------------------

    print("\nEvaluating on unseen test data...")

    test_loss, test_accuracy = best_model.evaluate(
        test_ds,
        verbose=1
    )

    y_true = np.concatenate([
        labels.numpy()
        for _, labels in test_ds
    ])

    probabilities = best_model.predict(
        test_ds,
        verbose=1
    )

    y_pred = np.argmax(
        probabilities,
        axis=1
    )

    print("\nFINAL TEST RESULTS")

    print(
        "Test accuracy:",
        round(
            accuracy_score(y_true, y_pred) * 100,
            2
        ),
        "%"
    )

    print(
        "Test loss:",
        round(float(test_loss), 4)
    )

    print("\nClassification report:\n")

    report = classification_report(
        y_true,
        y_pred,
        labels=[0, 1, 2],
        target_names=NAMES,
        zero_division=0,
        output_dict=True
    )

    print(
        classification_report(
            y_true,
            y_pred,
            labels=[0, 1, 2],
            target_names=NAMES,
            zero_division=0
        )
    )

    matrix = confusion_matrix(
        y_true,
        y_pred,
        labels=[0, 1, 2]
    )

    print("\nConfusion matrix:")
    print(matrix)

    # --------------------------------------------------
    # SAVE EVALUATION RESULTS
    # --------------------------------------------------

    results = {
        "test_accuracy": float(test_accuracy),
        "test_loss": float(test_loss),
        "classification_report": report,
        "confusion_matrix": matrix.tolist(),
        "class_names": NAMES,
        "test_images": int(len(test))
    }

    results_path = OUT / "evaluation_results.json"

    results_path.write_text(
        json.dumps(results, indent=2),
        encoding="utf-8"
    )

    CLASS_PATH.write_text(
        json.dumps(NAMES, indent=2),
        encoding="utf-8"
    )

    print("\nTraining and evaluation completed.")

    print("Best model:", MODEL_PATH)
    print("Class names:", CLASS_PATH)
    print("Evaluation results:", results_path)


if __name__ == "__main__":
    main()
