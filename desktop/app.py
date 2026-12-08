import tkinter as tk
from tkinter import filedialog, messagebox
from PIL import Image, ImageTk
from pathlib import Path
import requests

class App:
    def __init__(self,root):
        self.root=root; root.title("Skin Lesion Classification — Research Demo")
        root.geometry("720x610"); root.configure(bg="#f2f6fb"); self.path=None
        tk.Label(root,text="Skin Lesion Detection",font=("Segoe UI",23,"bold"),bg="#f2f6fb",fg="#17345b").pack(pady=18)
        tk.Label(root,text="MobileNetV2 · HAM10000 three-class prototype",bg="#f2f6fb",fg="#60748e").pack()
        self.preview=tk.Label(root,text="Choose a dermoscopic image",bg="white",width=50,height=16); self.preview.pack(pady=20)
        tk.Button(root,text="Choose Image",command=self.choose,padx=20,pady=8).pack()
        tk.Button(root,text="Predict",command=self.predict,bg="#2469b4",fg="white",padx=30,pady=9).pack(pady=12)
        self.result=tk.Label(root,text="Prediction will appear here",bg="#f2f6fb",font=("Segoe UI",13)); self.result.pack()
        tk.Label(root,text="Educational use only — not a medical diagnosis.",bg="#f2f6fb",fg="#a33").pack(side="bottom",pady=15)
    def choose(self):
        p=filedialog.askopenfilename(filetypes=[("Images","*.jpg *.jpeg *.png *.webp")])
        if not p:return
        self.path=p; im=Image.open(p).convert("RGB"); im.thumbnail((420,280))
        self.photo=ImageTk.PhotoImage(im); self.preview.configure(image=self.photo,text="",width=420,height=280)
    def predict(self):
        if not self.path: messagebox.showinfo("Select image","Choose an image first."); return
        try:
            with open(self.path,"rb") as f:
                r=requests.post("http://127.0.0.1:8000/api/predict",
                    files={"file":(Path(self.path).name,f,"image/jpeg")},timeout=120)
            d=r.json()
            if r.status_code!=200: raise RuntimeError(d.get("detail","Prediction failed"))
            self.result.config(text="Prediction: "+d["predicted_class"]+"\\n"+"\\n".join(
                x["class"]+": "+format(x["score"],".1%") for x in d["scores"]))
        except Exception as e: messagebox.showerror("Prediction unavailable",str(e))
if __name__=="__main__":
    root=tk.Tk(); App(root); root.mainloop()
