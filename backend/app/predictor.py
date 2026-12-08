
from pathlib import Path
import json
import cv2
import base64
import numpy as np
import tensorflow as tf

from tensorflow.keras.models import load_model
from tensorflow.keras.applications.mobilenet_v2 import preprocess_input


ROOT = Path(__file__).resolve().parents[2]
MODEL_DIR = ROOT / "backend" / "model"
MODEL_PATH = MODEL_DIR / "skin_lesion_mobilenetv2.keras"
CLASSES_PATH = MODEL_DIR / "class_names.json"

_model = None
_classes = None
_grad_model = None


def load_prediction_model():
    global _model, _classes, _grad_model

    # Load the trained model.
    if _model is None:
        if not MODEL_PATH.exists():
            raise FileNotFoundError(
                f"Trained model not found: {MODEL_PATH}"
            )

        if not CLASSES_PATH.exists():
            raise FileNotFoundError(
                f"Class names file not found: {CLASSES_PATH}"
            )

        _model = load_model(MODEL_PATH)

    # Load class names.
    if _classes is None:
        _classes = json.loads(
            CLASSES_PATH.read_text(encoding="utf-8")
        )

    # Build Grad-CAM model independently.
    if _grad_model is None:
        try:
            base_model = _model.get_layer(
                "mobilenetv2_1.00_224"
            )

            # Find the last convolutional layer.
            last_conv_layer = None

            for layer in reversed(base_model.layers):
                if isinstance(layer, tf.keras.layers.Conv2D):
                    last_conv_layer = layer
                    break

            if last_conv_layer is None:
                raise RuntimeError(
                    "No convolutional layer found in MobileNetV2."
                )

            # Create a feature extractor.
            feature_extractor = tf.keras.Model(
                inputs=base_model.input,
                outputs=last_conv_layer.output
            )

            # Rebuild the classification head after MobileNetV2.
            x = base_model.output

            base_index = _model.layers.index(base_model)

            for layer in _model.layers[base_index + 1:]:
                x = layer(x)

            # Create a connected Grad-CAM model.
            _grad_model = tf.keras.Model(
                inputs=base_model.input,
                outputs=[
                    feature_extractor.output,
                    x
                ]
            )

        except Exception as error:
            raise RuntimeError(
                "Grad-CAM initialization failed. "
                f"Details: {error}"
            ) from error

    return _model, _classes


def prepare_image(raw: bytes):
    image = cv2.imdecode(
        np.frombuffer(raw, np.uint8),
        cv2.IMREAD_COLOR
    )

    if image is None:
        raise ValueError(
            "Could not read the uploaded image."
        )

    original = image.copy()

    rgb = cv2.cvtColor(
        image,
        cv2.COLOR_BGR2RGB
    )

    resized = cv2.resize(
        rgb,
        (224, 224)
    )

    processed = preprocess_input(
        resized.astype(np.float32)
    )

    image_tensor = np.expand_dims(
        processed,
        axis=0
    )

    return original, image_tensor


def generate_gradcam(image_tensor, class_index):
    load_prediction_model()

    if _grad_model is None:
        raise RuntimeError(
            "Grad-CAM model is not initialized."
        )

    image_tensor = tf.convert_to_tensor(
        image_tensor,
        dtype=tf.float32
    )

    with tf.GradientTape() as tape:
        feature_maps, predictions = _grad_model(
            image_tensor,
            training=False
        )

        class_score = predictions[:, class_index]

    gradients = tape.gradient(
        class_score,
        feature_maps
    )

    if gradients is None:
        raise RuntimeError(
            "Grad-CAM gradients could not be calculated. "
            "Check the model architecture."
        )

    # Calculate channel importance.
    weights = tf.reduce_mean(
        gradients,
        axis=(1, 2)
    )

    # Weighted sum of feature maps.
    cam = tf.reduce_sum(
        feature_maps * weights[:, tf.newaxis, tf.newaxis, :],
        axis=-1
    )

    # Apply ReLU.
    cam = tf.nn.relu(cam)[0]

    cam = cam.numpy()

    # Resize heatmap.
    cam = cv2.resize(
        cam,
        (224, 224)
    )

    # Normalize.
    maximum = np.max(cam)

    if maximum > 0:
        cam = cam / maximum

    return cam


def create_heatmap_image(original, cam):
    height, width = original.shape[:2]

    heatmap = cv2.resize(
        cam,
        (width, height)
    )

    heatmap = np.uint8(
        255 * heatmap
    )

    colored_heatmap = cv2.applyColorMap(
        heatmap,
        cv2.COLORMAP_JET
    )

    overlay = cv2.addWeighted(
        original,
        0.55,
        colored_heatmap,
        0.45,
        0
    )

    success, encoded = cv2.imencode(
        ".jpg",
        overlay,
        [cv2.IMWRITE_JPEG_QUALITY, 90]
    )

    if not success:
        raise ValueError(
            "Could not generate the Grad-CAM image."
        )

    heatmap_base64 = base64.b64encode(
        encoded
    ).decode("utf-8")

    return f"data:image/jpeg;base64,{heatmap_base64}"


def predict_bytes(raw: bytes):
    model, classes = load_prediction_model()

    original, image_tensor = prepare_image(raw)

    # Generate classification scores.
    scores = model.predict(
        image_tensor,
        verbose=0
    )[0]

    if len(scores) != len(classes):
        raise RuntimeError(
            "The number of model outputs does not match "
            "the number of class names."
        )

    # Rank predictions.
    ranked = sorted(
        [
            {
                "class": classes[i],
                "score": float(scores[i])
            }
            for i in range(len(classes))
        ],
        key=lambda item: item["score"],
        reverse=True
    )

    predicted_index = int(
        np.argmax(scores)
    )

    # Generate Grad-CAM.
    cam = generate_gradcam(
        image_tensor,
        predicted_index
    )

    heatmap_image = create_heatmap_image(
        original,
        cam
    )

    return {
        "predicted_class": ranked[0]["class"],
        "confidence": ranked[0]["score"],
        "scores": ranked,
        "gradcam_image": heatmap_image,
        "notice": (
            "Educational model output only; "
            "not a medical diagnosis. Grad-CAM is an "
            "approximate model explanation, not a lesion boundary."
        )
    }
