from pathlib import Path
import json
import logging

from fastapi import FastAPI, UploadFile, File, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.database import engine, Base, get_db
from app import models
from app.models import Prediction
from app.auth import get_current_user
from app.auth_routes import router as auth_router
from app.predictor import predict_bytes, MODEL_PATH, CLASSES_PATH

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="DermaLens - Skin Lesion Classification API",
    description="Educational MobileNetV2 three-class HAM10000 classifier."
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

app.include_router(auth_router)

# Classification report file location
REPORT_PATH = (
    Path(__file__).resolve().parents[1]
    / "model"
    / "classification_report.json"
)

# Uploaded prediction images are stored separately from the database.
# This avoids changing the existing SQLite database schema.
UPLOADS_PATH = Path(__file__).resolve().parents[1] / "uploads"
UPLOADS_PATH.mkdir(parents=True, exist_ok=True)

IMAGE_EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp"
}


def get_saved_image_path(prediction_id: int, user_id: int):
    """Return the stored image path, if it exists, for this user's prediction."""
    user_folder = UPLOADS_PATH / str(user_id)
    for extension in IMAGE_EXTENSIONS.values():
        image_path = user_folder / f"{prediction_id}{extension}"
        if image_path.is_file():
            return image_path
    return None


@app.get("/")
def home():
    return {
        "project": "Skin Lesion Detection Using Deep Learning",
        "status": "online",
        "model_ready": MODEL_PATH.exists() and CLASSES_PATH.exists()
    }


@app.get("/api/health")
def health():
    return {
        "status": "healthy",
        "model_ready": MODEL_PATH.exists() and CLASSES_PATH.exists()
    }


@app.get("/api/model-report")
def get_model_report():
    if not REPORT_PATH.exists():
        raise HTTPException(
            status_code=404,
            detail="Classification report not found."
        )

    try:
        with open(REPORT_PATH, "r", encoding="utf-8") as file:
            report = json.load(file)
        return report
    except json.JSONDecodeError:
        raise HTTPException(
            status_code=500,
            detail="Classification report file contains invalid JSON."
        )


@app.post("/api/predict")
async def predict(
    file: UploadFile = File(...),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if file.content_type not in IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Upload a JPG, PNG or WEBP image."
        )

    raw = await file.read()

    if not raw:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is empty."
        )

    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="Image must be 10 MB or smaller."
        )

    try:
        result = predict_bytes(raw)
        scores = result.get("scores", [])

        if isinstance(scores, dict):
            saved_scores = {
                str(name): float(score)
                for name, score in scores.items()
            }
        else:
            saved_scores = [
                {
                    "class": item["class"],
                    "score": float(item["score"])
                }
                for item in scores
            ]

        confidence = float(result.get("confidence", 0))
        if confidence > 1:
            confidence /= 100

        prediction = Prediction(
            user_id=current_user.id,
            image_name=file.filename or "uploaded_image",
            predicted_class=result["predicted_class"],
            confidence=confidence,
            scores=saved_scores
        )

        db.add(prediction)
        db.commit()
        db.refresh(prediction)

        # Save the original uploaded image using the database prediction ID.
        # The user ID in the folder keeps each user's images separate.
        user_folder = UPLOADS_PATH / str(current_user.id)
        user_folder.mkdir(parents=True, exist_ok=True)
        image_path = user_folder / f"{prediction.id}{IMAGE_EXTENSIONS[file.content_type]}"

        try:
            image_path.write_bytes(raw)
            result["image_saved"] = True
        except OSError:
            logging.exception("Could not save uploaded image for prediction %s", prediction.id)
            result["image_saved"] = False

        result["history_id"] = prediction.id
        return result

    except FileNotFoundError as e:
        db.rollback()
        raise HTTPException(status_code=503, detail=str(e))

    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

    except Exception:
        db.rollback()
        logging.exception("Prediction failed")
        raise HTTPException(
            status_code=500,
            detail="Prediction failed. Check backend logs."
        )


@app.get("/api/history")
def get_prediction_history(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    predictions = (
        db.query(Prediction)
        .filter(Prediction.user_id == current_user.id)
        .order_by(Prediction.created_at.desc())
        .all()
    )

    history = []
    for item in predictions:
        image_path = get_saved_image_path(item.id, current_user.id)
        history.append({
            "id": item.id,
            "image_name": item.image_name,
            "predicted_class": item.predicted_class,
            "confidence": item.confidence,
            "scores": item.scores,
            "created_at": item.created_at.isoformat()
            if item.created_at else None,
            "image_available": image_path is not None,
            "image_url": f"/api/history/{item.id}/image"
            if image_path is not None else None
        })

    return history


@app.get("/api/history/{prediction_id}/image")
def get_prediction_image(
    prediction_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    prediction = (
        db.query(Prediction)
        .filter(
            Prediction.id == prediction_id,
            Prediction.user_id == current_user.id
        )
        .first()
    )

    if prediction is None:
        raise HTTPException(status_code=404, detail="Prediction record not found.")

    image_path = get_saved_image_path(prediction.id, current_user.id)
    if image_path is None:
        raise HTTPException(status_code=404, detail="No saved image is available for this prediction.")

    media_type = {
        ".jpg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp"
    }.get(image_path.suffix.lower(), "application/octet-stream")

    return FileResponse(
        path=image_path,
        media_type=media_type,
        filename=image_path.name
    )


@app.delete("/api/history/{prediction_id}")
def delete_prediction(
    prediction_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    prediction = (
        db.query(Prediction)
        .filter(
            Prediction.id == prediction_id,
            Prediction.user_id == current_user.id
        )
        .first()
    )

    if prediction is None:
        raise HTTPException(
            status_code=404,
            detail="Prediction record not found."
        )

    image_path = get_saved_image_path(prediction.id, current_user.id)

    db.delete(prediction)
    db.commit()

    if image_path is not None:
        try:
            image_path.unlink(missing_ok=True)
        except OSError:
            logging.exception("Could not delete image for prediction %s", prediction_id)

    return {
        "message": "Prediction deleted successfully.",
        "deleted_id": prediction_id
    }
