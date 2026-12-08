# Skin Lesion Detection Using Deep Learning

Educational three-class HAM10000 classifier: BCC (`bcc`), Melanoma (`mel`) and Nevus (`nv`).

Includes React/Vite website, FastAPI backend, MobileNetV2 training pipeline and Tkinter desktop client.

## Important
This is an academic research prototype, not a medical device. Predictions are not diagnoses and must not guide treatment. HAM10000 validation results do not establish clinical performance.

## Dataset
Download HAM10000 from an authorized source and review its license. Arrange files as:
```
dataset/HAM10000_metadata.csv
dataset/images/<image_id>.jpg
```
The training script filters `dx` to `bcc`, `mel`, `nv`; other HAM10000 categories are excluded.

## Install (Windows)
Python 3.11 and Node.js LTS are recommended. From this folder:
```
py -3.11 -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r backend/requirements.txt
python ml/train.py
```
Training downloads ImageNet MobileNetV2 weights and may take time. It saves the model in `backend/model/`, prints a Scikit-learn classification report and confusion matrix, and measures actual validation accuracy. Do not claim 81% unless your own run achieves it.

## Run website
Terminal 1:
```
cd backend
..\.venv\Scripts\activate
uvicorn app.main:app --reload
```
API docs: http://127.0.0.1:8000/docs

Terminal 2:
```
cd frontend
npm install
npm run dev
```
Open the exact Vite Local URL (usually http://localhost:5173). Keep both terminals open.

## Run Tkinter desktop app
With `.venv` active:
```
python desktop/app.py
```
The desktop client sends the image to the running API.

## Viva demo
1. Open the website and explain the objective.
2. Upload a dermoscopic image and run classification.
3. Explain the three output classes and model scores.
4. Show FastAPI `/docs` and the `/api/predict` endpoint.
5. Explain HAM10000 filtering, MobileNetV2 transfer learning, augmentation, class weights and fine-tuning.
6. Show the actual evaluation report from training.

## Notes
If the model has not been trained, the API starts but predictions return a clear “model not found” message. Use Python 3.11 if TensorFlow installation fails. This three-class subset does not classify all skin conditions and may not generalize to other populations or image sources.
