
import './style.css'
import { useEffect, useRef, useState } from 'react'
import Auth from './Auth'
import { jsPDF } from 'jspdf'
import {
  Activity,
  BrainCircuit,
  Upload,
  AlertTriangle,
  CheckCircle2,
  FileImage,
  Database,
  Layers,
  Target,
  BarChart3,
  Home,
  Clock,
  RefreshCw,
  Trash2,
  UserCircle,
  HelpCircle,
  Info
} from 'lucide-react'

const API = 'http://127.0.0.1:8000'

export default function App() {
  const ref = useRef(null)

  const [token, setToken] = useState(
    () => localStorage.getItem('dermalens_token') || ''
  )
  const [user, setUser] = useState(null)
  const [checkingAuth, setCheckingAuth] = useState(true)

  const [page, setPage] = useState('analysis')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [deletingId, setDeletingId] = useState(null)
  const [historySearch, setHistorySearch] = useState('')
  const [historyClassFilter, setHistoryClassFilter] = useState('all')

  const [modelReport, setModelReport] = useState(null)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportError, setReportError] = useState('')

  function handleLogin(data) {
    localStorage.setItem('dermalens_token', data.access_token)
    setToken(data.access_token)
    setUser(data.user)
  }

  function handleLogout() {
    localStorage.removeItem('dermalens_token')
    setToken('')
    setUser(null)
    setFile(null)
    setPreview('')
    setResult(null)
    setError('')
    setHistory([])
    setPage('analysis')
  }

  useEffect(() => {
    async function verifySession() {
      if (!token) {
        setCheckingAuth(false)
        return
      }

      try {
        const response = await fetch(API + '/api/auth/me', {
          headers: {
            Authorization: `Bearer ${token}`
          }
        })

        if (!response.ok) {
          handleLogout()
          return
        }

        const data = await response.json()
        setUser(data)
      } catch {
        handleLogout()
      } finally {
        setCheckingAuth(false)
      }
    }

    verifySession()
  }, [])

  async function loadHistory() {
    setHistoryLoading(true)
    setHistoryError('')

    try {
      const response = await fetch(API + '/api/history', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Could not load prediction history.')
      }

      setHistory(Array.isArray(data) ? data : [])
    } catch (e) {
      setHistoryError(
        e.message.includes('fetch')
          ? 'Cannot connect to the backend. Please check that FastAPI is running.'
          : e.message
      )
    } finally {
      setHistoryLoading(false)
    }
  }

  useEffect(() => {
    if (token && user && page === 'history') {
      loadHistory()
    }
  }, [page, token, user])

  async function loadModelReport() {
    setReportLoading(true)
    setReportError('')

    try {
      const response = await fetch(API + '/api/model-report')
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Could not load model evaluation report.')
      }

      setModelReport(data)
    } catch (e) {
      setReportError(
        e.message.includes('fetch')
          ? 'Cannot connect to the backend. Please check that FastAPI is running.'
          : e.message
      )
    } finally {
      setReportLoading(false)
    }
  }

  useEffect(() => {
    if (token && user && page === 'performance') {
      loadModelReport()
    }
  }, [page, token, user])

  async function downloadPredictionReport(item) {
    const doc = new jsPDF()
    const confidence = Number(item.confidence || 0)
    const confidencePercent = confidence <= 1 ? confidence * 100 : confidence
    const predictionDate = item.created_at
      ? new Date(item.created_at).toLocaleString()
      : 'Date unavailable'

    doc.setFontSize(20)
    doc.text('DermaLens - Prediction Report', 20, 22)

    doc.setFontSize(11)
    doc.text('Skin Lesion Detection Using Deep Learning', 20, 32)

    doc.setFontSize(14)
    doc.text('Prediction Details', 20, 50)

    doc.setFontSize(10)
    doc.text(`Record ID: ${item.id}`, 20, 63)
    doc.text(
      doc.splitTextToSize(
        `Image filename: ${String(item.image_name || 'Not available')}`,
        95
      ),
      20,
      73
    )
    doc.text(`Predicted class: ${item.predicted_class || 'Not available'}`, 20, 88)
    doc.text(`Model confidence: ${confidencePercent.toFixed(1)}%`, 20, 98)
    doc.text(`Prediction date: ${predictionDate}`, 20, 108)
    doc.text('Model architecture: MobileNetV2', 20, 118)
    doc.text('Dataset: HAM10000 (selected classes)', 20, 128)

    let imageAdded = false

    if (item.image_url) {
      try {
        const imageResponse = await fetch(`${API}${item.image_url}`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        })

        if (imageResponse.ok) {
          const imageBlob = await imageResponse.blob()

          const imageDataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result)
            reader.onerror = () => reject(new Error('Could not read the saved image.'))
            reader.readAsDataURL(imageBlob)
          })

          const imageFormat = imageBlob.type === 'image/png'
            ? 'PNG'
            : imageBlob.type === 'image/webp'
              ? 'WEBP'
              : 'JPEG'

          doc.setFontSize(11)
          doc.text('Uploaded skin image', 132, 48)
          doc.addImage(imageDataUrl, imageFormat, 130, 54, 60, 60, undefined, 'FAST')
          imageAdded = true
        }
      } catch (imageError) {
        console.error('Could not add prediction image to PDF:', imageError)
      }
    }

    if (!imageAdded) {
      doc.setFontSize(9)
      doc.setTextColor(130, 130, 130)
      doc.text(
        doc.splitTextToSize(
          'Original image is unavailable for this older record or could not be retrieved.',
          58
        ),
        132,
        62
      )
      doc.setTextColor(0, 0, 0)
    }

    doc.setFontSize(12)
    doc.text('Important Disclaimer', 20, 155)

    doc.setFontSize(10)
    const disclaimer = doc.splitTextToSize(
      'This report contains an educational AI model output only. It is not a medical diagnosis, medical advice, or a treatment recommendation. Do not use this result to make healthcare decisions. Consult a qualified healthcare professional for medical concerns.',
      170
    )
    doc.text(disclaimer, 20, 165)

    doc.save(`DermaLens_Report_${item.id}.pdf`)
  }

  async function deleteHistoryItem(item) {
    const confirmed = window.confirm(
      `Delete the prediction for "${item.image_name}"? This cannot be undone.`
    )

    if (!confirmed) return

    setDeletingId(item.id)
    setHistoryError('')

    try {
      const response = await fetch(`${API}/api/history/${item.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Could not delete this prediction.')
      }

      setHistory(current => current.filter(record => record.id !== item.id))
    } catch (e) {
      setHistoryError(
        e.message.includes('fetch')
          ? 'Cannot connect to the backend. Please check that FastAPI is running.'
          : e.message
      )
    } finally {
      setDeletingId(null)
    }
  }

  function select(f) {
    if (!f) return

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
      setError('Choose a JPG, PNG or WEBP image.')
      return
    }

    if (f.size > 10 * 1024 * 1024) {
      setError('Image must be 10 MB or smaller.')
      return
    }

    setFile(f)
    setPreview(URL.createObjectURL(f))
    setResult(null)
    setError('')
  }

  async function run() {
    if (!file) {
      setError('Choose an image first.')
      return
    }

    setBusy(true)
    setError('')
    setResult(null)

    const body = new FormData()
    body.append('file', file)

    try {
      const response = await fetch(API + '/api/predict', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body
      })

      const data = await response.json()

      if (!response.ok) {
        throw Error(data.detail || 'Prediction failed.')
      }

      setResult(data)
      await loadHistory()
    } catch (e) {
      setError(
        e.message.includes('fetch')
          ? 'Backend is not running. Start FastAPI on port 8000.'
          : e.message
      )
    } finally {
      setBusy(false)
    }
  }

  const navItems = [
    { id: 'analysis', label: 'Image analysis', icon: Home },
    { id: 'history', label: 'Prediction history', icon: Clock },
    { id: 'overview', label: 'Model overview', icon: BrainCircuit },
    { id: 'performance', label: 'Model performance', icon: BarChart3 },
    { id: 'dataset', label: 'Dataset & classes', icon: Database },
    { id: 'profile', label: 'My profile', icon: UserCircle },
    { id: 'about', label: 'About', icon: Info },
    { id: 'help', label: 'Help & support', icon: HelpCircle }
  ]

  const cardStyle = {
    background: '#0e1d32',
    border: '1px solid #223650',
    borderRadius: '12px',
    padding: '20px',
    marginBottom: '18px'
  }

  const infoStyle = {
    color: '#91b3dc',
    lineHeight: 1.8,
    fontSize: '14px'
  }

  const filteredHistory = history.filter((item) => {
    const query = historySearch.trim().toLowerCase()
    const searchableText = [item.image_name, item.predicted_class, item.id]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    const matchesSearch = !query || searchableText.includes(query)
    const matchesClass = historyClassFilter === 'all' ||
      String(item.predicted_class || '').toLowerCase() === historyClassFilter

    return matchesSearch && matchesClass
  })

  function renderHistory() {
    return (
      <>
        <section className="hero">
          <div>
            <label>USER ACCOUNT / SAVED RECORDS</label>
            <h1>Prediction <em>history</em></h1>
            <p>
              View the skin lesion classification results
              previously generated using your account.
            </p>
          </div>
          <Clock size={54} />
        </section>

        <div className="stats">
          <div>
            <small>TOTAL SAVED PREDICTIONS</small>
            <b>{history.length}</b>
            <span>Your account records</span>
          </div>

          <div>
            <small>MODEL ARCHITECTURE</small>
            <b>MobileNetV2</b>
            <span>Deep learning model</span>
          </div>

          <div>
            <small>RECORD STORAGE</small>
            <b>SQLite</b>
            <span>Database storage</span>
          </div>
        </div>

        <section className="panel" style={{ marginBottom: '18px' }}>
          <div className="paneltitle">
            <div>
              <h2>Previous analyses</h2>
              <p>Your saved prediction records</p>
            </div>

            <button
              type="button"
              onClick={loadHistory}
              disabled={historyLoading}
              style={{
                width: 'auto',
                marginTop: 0,
                display: 'flex',
                alignItems: 'center',
                gap: '7px'
              }}
            >
              <RefreshCw size={15} />
              {historyLoading ? 'Loading...' : 'Refresh'}
            </button>
          </div>

          {historyError && (
            <div className="error">
              <AlertTriangle size={16} />
              {historyError}
            </div>
          )}

          {history.length > 0 && (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '10px',
              margin: '16px 0'
            }}>
              <input
                type="search"
                value={historySearch}
                onChange={(event) => setHistorySearch(event.target.value)}
                placeholder="Search image name, class or record ID..."
                aria-label="Search prediction history"
                style={{
                  width: '100%',
                  minWidth: 0,
                  boxSizing: 'border-box',
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid #35516f',
                  background: '#101f34',
                  color: '#e5f0ff'
                }}
              />

              <select
                value={historyClassFilter}
                onChange={(event) => setHistoryClassFilter(event.target.value)}
                aria-label="Filter predictions by class"
                style={{
                  width: '100%',
                  minWidth: 0,
                  boxSizing: 'border-box',
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid #35516f',
                  background: '#101f34',
                  color: '#e5f0ff'
                }}
              >
                <option value="all">All predicted classes</option>
                <option value="bcc">BCC</option>
                <option value="melanoma">Melanoma</option>
                <option value="nevus">Nevus</option>
              </select>
            </div>
          )}

          {history.length > 0 && (
            <p style={{ color: '#91b3dc', fontSize: '13px', margin: '0 0 12px' }}>
              Showing {filteredHistory.length} of {history.length} saved predictions
            </p>
          )}

          {historyLoading && history.length === 0 ? (
            <div className="empty">
              <Clock size={35} />
              <b>Loading prediction history...</b>
              <span>Please wait while your records are retrieved.</span>
            </div>
          ) : history.length === 0 && !historyError ? (
            <div className="empty">
              <FileImage size={38} />
              <b>No saved predictions yet</b>
              <span>
                Go to Image analysis, upload an image and run classification.
                Your results will appear here.
              </span>
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="empty">
              <FileImage size={38} />
              <b>No matching predictions</b>
              <span>Try another image name, record ID or predicted class.</span>
              <button
                type="button"
                onClick={() => {
                  setHistorySearch('')
                  setHistoryClassFilter('all')
                }}
                style={{ width: 'auto', marginTop: '10px' }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '12px' }}>
              {filteredHistory.map((item) => {
                const confidence = Number(item.confidence || 0)
                const confidencePercent = confidence <= 1
                  ? confidence * 100
                  : confidence

                return (
                  <div
                    key={item.id}
                    style={{
                      background: '#101f34',
                      border: '1px solid #263d59',
                      borderRadius: '10px',
                      padding: '16px',
                      display: 'grid',
                      gap: '9px'
                    }}
                  >
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '8px'
                    }}>
                      <strong style={{ color: '#e5f0ff' }}>
                        <FileImage
                          size={15}
                          style={{ verticalAlign: 'middle', marginRight: '7px' }}
                        />
                        {item.image_name}
                      </strong>

                      <span style={{ color: '#78baff', fontSize: '12px' }}>
                        Record #{item.id}
                      </span>
                    </div>

                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px'
                    }}>
                      <span style={{ color: '#91b3dc', fontSize: '13px' }}>
                        Predicted class
                      </span>
                      <strong style={{ color: '#70c6a0' }}>
                        {item.predicted_class}
                      </strong>
                    </div>

                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px'
                    }}>
                      <span style={{ color: '#91b3dc', fontSize: '13px' }}>
                        Model confidence
                      </span>
                      <strong style={{ color: '#e5f0ff' }}>
                        {confidencePercent.toFixed(1)}%
                      </strong>
                    </div>

                    <div style={{
                      height: '6px',
                      background: '#263d59',
                      borderRadius: '10px',
                      overflow: 'hidden'
                    }}>
                      <div style={{
                        width: `${Math.min(100, Math.max(0, confidencePercent))}%`,
                        height: '100%',
                        background: '#65b6ff',
                        borderRadius: '10px'
                      }} />
                    </div>

                    <span style={{ color: '#829bb9', fontSize: '12px' }}>
                      <Clock
                        size={13}
                        style={{ verticalAlign: 'middle', marginRight: '5px' }}
                      />
                      {item.created_at
                        ? new Date(item.created_at).toLocaleString()
                        : 'Date unavailable'}
                    </span>

                    <div style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      flexWrap: 'wrap',
                      gap: '10px'
                    }}>
                      <button
                        type="button"
                        onClick={() => downloadPredictionReport(item)}
                        style={{
                          width: 'auto',
                          marginTop: 0,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '7px',
                          padding: '9px 13px',
                          background: '#173d5d',
                          border: '1px solid #3675a5',
                          color: '#d9efff',
                          cursor: 'pointer'
                        }}
                      >
                        Download PDF
                      </button>

                      <button
                        type="button"
                        onClick={() => deleteHistoryItem(item)}
                        disabled={deletingId === item.id}
                        style={{
                          width: 'auto',
                          marginTop: 0,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '7px',
                          padding: '9px 13px',
                          background: '#542b38',
                          border: '1px solid #8b4054',
                          color: '#ffdce4',
                          cursor: deletingId === item.id ? 'wait' : 'pointer',
                          opacity: deletingId === item.id ? 0.65 : 1
                        }}
                      >
                        <Trash2 size={14} />
                        {deletingId === item.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <p className="warning" style={{ marginTop: '18px' }}>
            <AlertTriangle size={15} />
            These saved results are educational model outputs only.
            They are not medical diagnoses.
          </p>
        </section>
      </>
    )
  }

  function renderOverview() {
    return (
      <>
        <section className="hero">
          <div>
            <label>DEEP LEARNING / TRANSFER LEARNING</label>
            <h1>Model <em>overview</em></h1>
            <p>
              Explore the architecture and training methodology
              used in the DermaLens skin lesion classification model.
            </p>
          </div>
          <BrainCircuit size={54} />
        </section>

        <div className="stats">
          <div>
            <small>MODEL ARCHITECTURE</small>
            <b>MobileNetV2</b>
            <span>Transfer learning</span>
          </div>
          <div>
            <small>VALIDATION ACCURACY</small>
            <b>74%</b>
            <span>Validation dataset</span>
          </div>
          <div>
            <small>OUTPUT CLASSES</small>
            <b>03 classes</b>
            <span>BCC · Melanoma · Nevus</span>
          </div>
        </div>

        <section style={cardStyle}>
          <h2>About MobileNetV2</h2>
          <p style={infoStyle}>
            MobileNetV2 is a convolutional neural network architecture
            designed for efficient image classification. This project
            uses transfer learning with ImageNet-pretrained weights
            and fine-tunes the final layers using HAM10000 images.
          </p>
        </section>

        <section style={cardStyle}>
          <h2>Model training configuration</h2>
          <p style={infoStyle}>Framework: TensorFlow / Keras</p>
          <p style={infoStyle}>Architecture: MobileNetV2</p>
          <p style={infoStyle}>Learning approach: Transfer learning and fine-tuning</p>
          <p style={infoStyle}>Image dimensions: 224 × 224 pixels</p>
          <p style={infoStyle}>Optimizer: Adam</p>
          <p style={infoStyle}>Loss: Sparse categorical crossentropy</p>
          <p style={infoStyle}>Data augmentation: Flip, rotation, zoom and contrast</p>
        </section>

        <section style={cardStyle}>
          <h2><BarChart3 size={19} /> Validation performance</h2>
          <h1 style={{ color: '#65b6ff', fontSize: '42px' }}>74%</h1>
          <p style={infoStyle}>
            Overall validation accuracy on 1,667 validation images.
          </p>
          <p style={infoStyle}>
            BCC recall: 91% · Melanoma recall: 44% · Nevus recall: 77%
          </p>
          <p style={{ color: '#f0b65c', fontSize: '12px' }}>
            These results are for educational research, not clinical diagnosis.
          </p>
        </section>
      </>
    )
  }

  function renderPerformance() {
    const report = modelReport
    const classes = report?.classes || {}
    const matrix = report?.confusion_matrix || []
    const classOrder = report?.class_order || Object.keys(classes)

    return (
      <>
        <section className="hero">
          <div>
            <label>MODEL EVALUATION / CLASSIFICATION METRICS</label>
            <h1>Model <em>performance</em></h1>
            <p>
              Validation results for the MobileNetV2 model using the selected
              HAM10000 classes.
            </p>
          </div>
          <BarChart3 size={54} />
        </section>

        {reportLoading && (
          <section className="panel">
            <div className="empty">
              <RefreshCw size={30} />
              <b>Loading model evaluation report...</b>
              <span>Please wait while the saved evaluation metrics are retrieved.</span>
            </div>
          </section>
        )}

        {reportError && (
          <div className="error" style={{ marginBottom: '18px' }}>
            <AlertTriangle size={16} />
            {reportError}
            <button
              type="button"
              onClick={loadModelReport}
              style={{ width: 'auto', marginTop: 0, marginLeft: 'auto' }}
            >
              Retry
            </button>
          </div>
        )}

        {report && (
          <>
            <div className="stats">
              <div>
                <small>VALIDATION ACCURACY</small>
                <b>{(Number(report.validation_accuracy) * 100).toFixed(1)}%</b>
                <span>Overall validation result</span>
              </div>
              <div>
                <small>VALIDATION IMAGES</small>
                <b>{Number(report.total_validation_images).toLocaleString()}</b>
                <span>Images evaluated</span>
              </div>
              <div>
                <small>MODEL ARCHITECTURE</small>
                <b>{report.model_name}</b>
                <span>{report.dataset} dataset</span>
              </div>
            </div>

            <section className="panel" style={{ marginBottom: '18px' }}>
              <div className="paneltitle">
                <div>
                  <h2>Classification report</h2>
                  <p>Precision, recall and F1-score by class</p>
                </div>
                <BarChart3 size={22} />
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  minWidth: '520px',
                  color: '#dceaff'
                }}>
                  <thead>
                    <tr style={{ color: '#91b3dc', textAlign: 'left' }}>
                      {['Class', 'Precision', 'Recall', 'F1-score', 'Support'].map(label => (
                        <th key={label} style={{
                          padding: '12px 10px',
                          borderBottom: '1px solid #2a405c',
                          fontSize: '12px'
                        }}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {classOrder.map(className => {
                      const item = classes[className] || {}

                      return (
                        <tr key={className}>
                          <td style={{ padding: '13px 10px', borderBottom: '1px solid #203650' }}>
                            <strong>{className}</strong>
                          </td>
                          <td style={{ padding: '13px 10px', borderBottom: '1px solid #203650' }}>
                            {(Number(item.precision) * 100).toFixed(1)}%
                          </td>
                          <td style={{ padding: '13px 10px', borderBottom: '1px solid #203650' }}>
                            {(Number(item.recall) * 100).toFixed(1)}%
                          </td>
                          <td style={{ padding: '13px 10px', borderBottom: '1px solid #203650' }}>
                            {(Number(item.f1_score) * 100).toFixed(1)}%
                          </td>
                          <td style={{ padding: '13px 10px', borderBottom: '1px solid #203650' }}>
                            {Number(item.support).toLocaleString()}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <p className="warning" style={{ marginTop: '16px' }}>
                <AlertTriangle size={15} />
                Recall differs across classes; the model's results should not be interpreted
                as a medical diagnosis or as proof that a lesion is safe or harmful.
              </p>
            </section>

            <section className="panel" style={{ marginBottom: '18px' }}>
              <div className="paneltitle">
                <div>
                  <h2>Confusion matrix</h2>
                  <p>Rows represent actual classes; columns represent predicted classes</p>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{
                  width: '100%',
                  maxWidth: '650px',
                  borderCollapse: 'separate',
                  borderSpacing: '6px',
                  textAlign: 'center',
                  color: '#e5f0ff'
                }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '8px', color: '#91b3dc' }}>Actual ↓ / Predicted →</th>
                      {classOrder.map(name => (
                        <th key={name} style={{ padding: '8px', color: '#91b3dc' }}>{name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.map((row, rowIndex) => (
                      <tr key={classOrder[rowIndex]}>
                        <th style={{ padding: '10px', color: '#91b3dc' }}>
                          {classOrder[rowIndex]}
                        </th>
                        {row.map((value, colIndex) => (
                          <td key={colIndex} style={{
                            padding: '16px 12px',
                            borderRadius: '8px',
                            background: rowIndex === colIndex ? '#18543f' : '#172b43',
                            border: '1px solid #304762',
                            fontWeight: 700
                          }}>{Number(value).toLocaleString()}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p style={infoStyle}>
                Diagonal cells show correct classifications. Off-diagonal cells show
                cases where the model predicted a different class.
              </p>
            </section>

            <section className="panel">
              <div className="paneltitle">
                <div>
                  <h2>About these results</h2>
                  <p>{report.model_name} · {report.dataset}</p>
                </div>
              </div>

              <p style={infoStyle}>
                The report is loaded from the saved validation evaluation file.
                Support indicates the number of validation images belonging to each class.
              </p>

              <p className="warning">
                <AlertTriangle size={15} />
                {report.disclaimer}
              </p>
            </section>
          </>
        )}
      </>
    )
  }

  function renderProfile() {
    const displayName = user?.name || 'User'
    const displayEmail = user?.email || 'Email not available'

    const initials = displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(part => part[0].toUpperCase())
      .join('')

    return (
      <>
        <section className="hero">
          <div>
            <label>ACCOUNT / PERSONAL INFORMATION</label>
            <h1>My <em>profile</em></h1>
            <p>
              View the account information currently associated
              with your DermaLens sign-in.
            </p>
          </div>
          <UserCircle size={54} />
        </section>

        <section className="panel" style={{ marginBottom: '18px' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '18px',
            flexWrap: 'wrap',
            padding: '8px 0 20px'
          }}>
            <div style={{
              width: '76px',
              height: '76px',
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              background: '#173d5d',
              border: '1px solid #3675a5',
              color: '#d9efff',
              fontSize: '25px',
              fontWeight: 700
            }}>
              {initials || 'U'}
            </div>

            <div>
              <h2 style={{ margin: '0 0 6px', color: '#e5f0ff' }}>
                {displayName}
              </h2>
              <p style={{ margin: 0, color: '#91b3dc' }}>
                {displayEmail}
              </p>
              <span style={{
                display: 'inline-block',
                marginTop: '9px',
                padding: '5px 10px',
                borderRadius: '20px',
                background: '#153c32',
                color: '#8ee0bb',
                fontSize: '12px'
              }}>
                Signed in
              </span>
            </div>
          </div>

          <div style={{
            borderTop: '1px solid #263d59',
            paddingTop: '18px'
          }}>
            <h2>Account information</h2>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '14px',
              marginTop: '14px'
            }}>
              <div style={cardStyle}>
                <small style={{ color: '#91b3dc' }}>FULL NAME</small>
                <p style={{ color: '#e5f0ff', marginBottom: 0, overflowWrap: 'anywhere' }}>
                  {displayName}
                </p>
              </div>

              <div style={cardStyle}>
                <small style={{ color: '#91b3dc' }}>EMAIL ADDRESS</small>
                <p style={{ color: '#e5f0ff', marginBottom: 0, overflowWrap: 'anywhere' }}>
                  {displayEmail}
                </p>
              </div>

              <div style={cardStyle}>
                <small style={{ color: '#91b3dc' }}>ACCOUNT STATUS</small>
                <p style={{ color: '#8ee0bb', marginBottom: 0 }}>
                  Authenticated
                </p>
              </div>

              <div style={cardStyle}>
                <small style={{ color: '#91b3dc' }}>SAVED PREDICTIONS</small>
                <p style={{ color: '#e5f0ff', marginBottom: 0 }}>
                  {history.length}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="panel" style={{ marginBottom: '18px' }}>
          <div className="paneltitle">
            <div>
              <h2>About DermaLens</h2>
              <p>Academic deep learning research platform</p>
            </div>
            <BrainCircuit size={22} />
          </div>

          <p style={infoStyle}>
            DermaLens is a student project for educational skin-lesion
            image classification. It uses a MobileNetV2 model trained
            with selected categories from the HAM10000 dataset.
          </p>

          <p style={infoStyle}>
            Model output categories: BCC, Melanoma and Nevus.
          </p>

          <p style={infoStyle}>
            Backend: FastAPI · Frontend: React · Database: SQLite
          </p>

          <p className="warning">
            <AlertTriangle size={15} />
            DermaLens is for educational and research purposes only.
            It is not a medical diagnostic tool.
          </p>
        </section>

        <section className="panel">
          <div className="paneltitle">
            <div>
              <h2>Account session</h2>
              <p>Manage the current sign-in session</p>
            </div>
          </div>

          <p style={infoStyle}>
            You are currently signed in. Logging out will end this session
            on this browser.
          </p>

          <button
            type="button"
            onClick={handleLogout}
            style={{ width: 'auto', marginTop: '8px' }}
          >
            Log out
          </button>
        </section>
      </>
    )
  }

  function renderAbout() {
    return (
      <>
        <section className="hero">
          <div>
            <label>PROJECT INFORMATION</label>
            <h1>About <em>DermaLens</em></h1>
            <p>
              An academic deep learning project for educational
              skin-lesion image classification.
            </p>
          </div>
          <Info size={54} />
        </section>

        <section className="panel" style={{ marginBottom: '18px' }}>
          <h2>Project overview</h2>
          <p style={infoStyle}>
            DermaLens uses a MobileNetV2 deep learning model to classify
            uploaded skin-lesion images into three supported categories:
            Basal Cell Carcinoma (BCC), Melanoma and Nevus.
          </p>
          <p style={infoStyle}>
            The model was trained using selected images from the HAM10000
            dataset. The application provides image prediction, confidence
            scores, prediction history and model-performance information.
          </p>
        </section>

        <section className="panel" style={{ marginBottom: '18px' }}>
          <h2>Technology used</h2>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '12px',
            marginTop: '14px'
          }}>
            {[
              ['Deep learning', 'TensorFlow / Keras'],
              ['Model architecture', 'MobileNetV2'],
              ['Backend API', 'Python / FastAPI'],
              ['Frontend', 'React'],
              ['Database', 'SQLite'],
              ['Dataset', 'HAM10000']
            ].map(([heading, value]) => (
              <div key={heading} style={cardStyle}>
                <small style={{ color: '#91b3dc' }}>{heading.toUpperCase()}</small>
                <p style={{ color: '#e5f0ff', marginBottom: 0 }}>{value}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <h2>Important medical disclaimer</h2>
          <p className="warning">
            <AlertTriangle size={15} />
            DermaLens is an academic demonstration and is not a medical
            diagnostic tool. Its predictions may be incorrect and must not
            be used to make medical decisions. Consult a qualified
            healthcare professional for medical advice.
          </p>
        </section>
      </>
    )
  }

  function renderHelp() {
    const faqs = [
      {
        question: 'How do I analyse an image?',
        answer: 'Open Image Analysis, choose a supported JPG, PNG or WEBP image, and start the prediction.'
      },
      {
        question: 'Which image categories can the model predict?',
        answer: 'The current model supports BCC, Melanoma and Nevus.'
      },
      {
        question: 'Where can I find previous predictions?',
        answer: 'Open Prediction History. Your saved records are associated with your signed-in account.'
      },
      {
        question: 'Can I download a prediction report?',
        answer: 'Use the Download PDF option for a history record. The report may include the uploaded image when it is available on the server.'
      },
      {
        question: 'What does the confidence score mean?',
        answer: 'It is the model’s estimated score for its predicted class. It is not a measure of medical certainty.'
      },
      {
        question: 'Is DermaLens suitable for diagnosis?',
        answer: 'No. This is an educational project, not a clinical diagnostic system. Speak with a qualified healthcare professional about any skin concern.'
      }
    ]

    return (
      <>
        <section className="hero">
          <div>
            <label>GUIDANCE / FREQUENTLY ASKED QUESTIONS</label>
            <h1>Help & <em>support</em></h1>
            <p>
              Quick guidance for using the DermaLens application.
            </p>
          </div>
          <HelpCircle size={54} />
        </section>

        <section className="panel">
          <h2>Frequently asked questions</h2>

          <div style={{ display: 'grid', gap: '12px', marginTop: '16px' }}>
            {faqs.map((faq, index) => (
              <details
                key={faq.question}
                style={{
                  padding: '14px',
                  border: '1px solid #263d59',
                  borderRadius: '10px',
                  background: '#101f32'
                }}
              >
                <summary style={{
                  cursor: 'pointer',
                  color: '#e5f0ff',
                  fontWeight: 600
                }}>
                  {index + 1}. {faq.question}
                </summary>

                <p style={{ ...infoStyle, margin: '12px 0 0' }}>
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="panel" style={{ marginTop: '18px' }}>
          <h2>Before reporting a problem</h2>

          <ul style={{ ...infoStyle, paddingLeft: '20px' }}>
            <li>Check that both the backend and frontend servers are running.</li>
            <li>Make sure you are signed in.</li>
            <li>Use a supported image format and keep the image under the upload limit.</li>
            <li>Refresh the page and try again if a request appears stuck.</li>
          </ul>

          <p style={infoStyle}>
            This project does not currently provide a live support or ticketing
            service. For a technical issue, note the page, action and error
            message so it can be investigated.
          </p>
        </section>
      </>
    )
  }

  function renderDataset() {
    return (
      <>
        <section className="hero">
          <div>
            <label>HAM10000 / DATASET INFORMATION</label>
            <h1>Dataset <em>& classes</em></h1>
            <p>
              Explore the dataset and three selected skin lesion
              categories used to train the classification model.
            </p>
          </div>
          <Database size={54} />
        </section>

        <div className="stats">
          <div>
            <small>TOTAL DATASET IMAGES</small>
            <b>10,015</b>
            <span>HAM10000 dataset</span>
          </div>
          <div>
            <small>SELECTED CLASSES</small>
            <b>03</b>
            <span>BCC, Melanoma, Nevus</span>
          </div>
          <div>
            <small>SELECTED IMAGES</small>
            <b>8,332</b>
            <span>Three classes</span>
          </div>
        </div>

        <section style={cardStyle}>
          <h2><Database size={19} /> About HAM10000</h2>
          <p style={infoStyle}>
            HAM10000 stands for Human Against Machine with 10,000
            training images. It is a publicly available collection
            of dermatoscopic images used for academic research
            in skin lesion classification.
          </p>
          <p style={infoStyle}>
            The original dataset contains seven diagnostic categories.
            This project selects three categories for its model.
          </p>
        </section>

        <section style={cardStyle}>
          <h2><Layers size={19} /> Selected classification categories</h2>

          <div className="catgrid">
            <div>
              <b>BCC</b>
              <span>Basal Cell Carcinoma</span>
              <span>514 original images</span>
            </div>
            <div>
              <b>Melanoma</b>
              <span>Melanocytic malignancy category</span>
              <span>1,113 original images</span>
            </div>
            <div>
              <b>Nevus</b>
              <span>Melanocytic nevus</span>
              <span>6,705 original images</span>
            </div>
          </div>
        </section>

        <section style={cardStyle}>
          <h2><Target size={19} /> Dataset preparation</h2>
          <p style={infoStyle}>Total original images: 10,015</p>
          <p style={infoStyle}>Selected images: 8,332</p>
          <p style={infoStyle}>Training images: approximately 6,665</p>
          <p style={infoStyle}>Validation images: 1,667</p>
          <p style={infoStyle}>Images resized to 224 × 224 pixels.</p>
        </section>
      </>
    )
  }

  function renderAnalysis() {
    const predictionScores = Array.isArray(result?.scores)
      ? result.scores
      : Object.entries(result?.scores || {}).map(([name, score]) => ({
          class: name,
          score
        }))

    const confidence = Number(result?.confidence || 0)
    const confidencePercent = confidence <= 1
      ? confidence * 100
      : confidence

    return (
      <>
        <section className="hero">
          <div>
            <label>MOBILENETV2 · TRANSFER LEARNING</label>
            <h1>Skin lesion <em>classification</em></h1>
            <p>
              Upload a dermoscopic image to explore the three-class
              research model trained on selected HAM10000 categories.
            </p>
          </div>
          <BrainCircuit size={54} />
        </section>

        <div className="stats">
          <div>
            <small>MODEL ARCHITECTURE</small>
            <b>MobileNetV2</b>
            <span>Transfer learning</span>
          </div>
          <div>
            <small>INPUT SIZE</small>
            <b>224 × 224</b>
            <span>RGB image</span>
          </div>
          <div>
            <small>OUTPUT CLASSES</small>
            <b>03 classes</b>
            <span>BCC · Melanoma · Nevus</span>
          </div>
        </div>

        <div className="columns">
          <section className="panel">
            <div className="paneltitle">
              <div>
                <h2>Image analysis</h2>
                <p>Upload a dermoscopic image for inference</p>
              </div>
              <small>01 / INPUT</small>
            </div>

            <div
              className="drop"
              onClick={() => ref.current?.click()}
              onDragOver={e => e.preventDefault()}
              onDrop={e => {
                e.preventDefault()
                select(e.dataTransfer.files[0])
              }}
            >
              {preview ? (
                <img src={preview} alt="Selected skin lesion" />
              ) : (
                <>
                  <Upload size={30} />
                  <b>Drop image here or browse files</b>
                  <span>JPG, PNG, WEBP · Max 10 MB</span>
                </>
              )}

              <input
                ref={ref}
                hidden
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={e => select(e.target.files[0])}
              />
            </div>

            {file && (
              <p className="filename">
                <FileImage size={16} /> {file.name}
              </p>
            )}

            <button onClick={run} disabled={!file || busy}>
              {busy ? 'Analyzing...' : 'Run classification'}
            </button>

            {error && (
              <div className="error">
                <AlertTriangle size={16} /> {error}
              </div>
            )}

            <div className="warning">
              <AlertTriangle size={16} />
              Research use only. Not a medical diagnosis or treatment recommendation.
            </div>
          </section>

          <section className="panel">
            <div className="paneltitle">
              <div>
                <h2>Prediction result</h2>
                <p>Model output and visual explanation</p>
              </div>
              <small>02 / OUTPUT</small>
            </div>

            {!result ? (
              <div className="empty">
                <BrainCircuit size={38} />
                <b>Awaiting image analysis</b>
                <span>
                  Upload an image and run classification to view model output
                  and its Grad-CAM heatmap.
                </span>
              </div>
            ) : (
              <div className="output">
                <label>TOP PREDICTED CLASS</label>

                <h2>
                  <CheckCircle2 /> {result.predicted_class}
                </h2>

                <div style={{
                  background: '#101f34',
                  border: '1px solid #263d59',
                  borderRadius: '10px',
                  padding: '14px',
                  margin: '16px 0'
                }}>
                  <p style={{
                    color: '#91b3dc',
                    margin: '0 0 7px',
                    fontSize: '13px'
                  }}>
                    Model confidence
                  </p>

                  <strong style={{
                    color: '#70c6a0',
                    fontSize: '28px'
                  }}>
                    {confidencePercent.toFixed(1)}%
                  </strong>
                </div>

                <h3 style={{
                  color: '#e5f0ff',
                  marginBottom: '12px'
                }}>
                  Visual explanation — Grad-CAM
                </h3>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '12px',
                  marginBottom: '18px'
                }}>
                  <div style={{
                    background: '#101f34',
                    border: '1px solid #263d59',
                    borderRadius: '10px',
                    padding: '10px',
                    minWidth: 0
                  }}>
                    <p style={{
                      color: '#91b3dc',
                      fontSize: '12px',
                      margin: '0 0 9px'
                    }}>
                      ORIGINAL IMAGE
                    </p>

                    <img
                      src={preview}
                      alt="Original uploaded skin lesion"
                      style={{
                        width: '100%',
                        height: '190px',
                        objectFit: 'contain',
                        borderRadius: '7px',
                        background: '#081326'
                      }}
                    />
                  </div>

                  <div style={{
                    background: '#101f34',
                    border: '1px solid #263d59',
                    borderRadius: '10px',
                    padding: '10px',
                    minWidth: 0
                  }}>
                    <p style={{
                      color: '#91b3dc',
                      fontSize: '12px',
                      margin: '0 0 9px'
                    }}>
                      GRAD-CAM HEATMAP
                    </p>

                    {result.gradcam_image ? (
                      <img
                        src={result.gradcam_image}
                        alt="Grad-CAM heatmap overlay"
                        style={{
                          width: '100%',
                          height: '190px',
                          objectFit: 'contain',
                          borderRadius: '7px',
                          background: '#081326'
                        }}
                      />
                    ) : (
                      <div className="empty" style={{ minHeight: '190px' }}>
                        <AlertTriangle size={25} />
                        <span>Heatmap was not returned by the backend.</span>
                      </div>
                    )}
                  </div>
                </div>

                <p style={{
                  color: '#91b3dc',
                  fontSize: '12px',
                  lineHeight: 1.7
                }}>
                  Grad-CAM uses a heatmap overlay to highlight image regions
                  that influenced the model's prediction. It is an approximate
                  model explanation, not a lesion boundary or proof of disease.
                </p>

                <h3 style={{
                  color: '#e5f0ff',
                  marginTop: '20px'
                }}>
                  Class probability scores
                </h3>

                <div className="scorelist">
                  {predictionScores.map(s => {
                    const percentage = Number(s.score) * 100

                    return (
                      <div className="score" key={s.class}>
                        <p>
                          {s.class}
                          <b>{percentage.toFixed(1)}%</b>
                        </p>

                        <div>
                          <i style={{
                            width: `${Math.min(100, Math.max(0, percentage))}%`
                          }} />
                        </div>
                      </div>
                    )
                  })}
                </div>

                <p className="warning">
                  <AlertTriangle size={16} />
                  {result.notice ||
                    'Educational model output only; not a medical diagnosis.'}
                </p>
              </div>
            )}
          </section>
        </div>

        <section className="categories">
          <h2>Classification categories</h2>
          <p>Three selected labels from HAM10000 metadata</p>

          <div className="catgrid">
            <div>
              <b>BCC</b>
              <span>Basal Cell Carcinoma</span>
            </div>
            <div>
              <b>Melanoma</b>
              <span>Melanocytic malignancy category</span>
            </div>
            <div>
              <b>Nevus</b>
              <span>Melanocytic nevus</span>
            </div>
          </div>
        </section>
      </>
    )
  }

  if (checkingAuth) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: '#081326',
        color: '#78baff'
      }}>
        Checking your session...
      </div>
    )
  }

  if (!token || !user) {
    return <Auth onLogin={handleLogin} />
  }

  return (
    <div className="layout">
      <style>{`
        .layout {
          min-width: 0;
        }

        .layout > aside {
          min-width: 0;
        }

        .layout > main {
          min-width: 0;
          width: 100%;
          box-sizing: border-box;
        }

        .layout img,
        .layout canvas,
        .layout table {
          max-width: 100%;
        }

        .layout button,
        .layout input,
        .layout select,
        .layout textarea {
          max-width: 100%;
          box-sizing: border-box;
        }

        @media (max-width: 900px) {
          .layout {
            grid-template-columns: 210px minmax(0, 1fr) !important;
          }

          .layout > main {
            padding: 20px !important;
          }

          .hero {
            gap: 16px;
          }
        }

        @media (max-width: 680px) {
          .layout {
            display: flex !important;
            flex-direction: column !important;
            min-height: 100vh;
          }

          .layout > aside {
            position: relative !important;
            top: auto !important;
            width: 100% !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            box-sizing: border-box;
            padding: 14px !important;
          }

          .layout > aside .brand {
            margin-bottom: 12px;
          }

          .layout > aside .navhead,
          .layout > aside .sidefoot {
            display: none !important;
          }

          .layout > aside .nav {
            display: inline-flex !important;
            width: auto !important;
            min-height: 40px;
            margin: 3px !important;
            padding: 9px 11px !important;
            white-space: nowrap;
          }

          .layout > aside {
            display: block !important;
          }

          .layout > main {
            width: 100% !important;
            padding: 16px 12px 28px !important;
          }

          .layout > main > header {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            font-size: 11px;
          }

          .hero {
            align-items: flex-start !important;
            padding: 18px !important;
          }

          .hero h1 {
            font-size: clamp(25px, 7vw, 36px) !important;
            overflow-wrap: anywhere;
          }

          .hero > svg {
            width: 34px;
            height: 34px;
            flex: 0 0 auto;
          }

          .stats {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }

          .panel {
            padding: 14px !important;
            min-width: 0;
          }

          .paneltitle {
            flex-wrap: wrap;
            gap: 10px;
          }

          .layout table {
            display: block;
            overflow-x: auto;
            white-space: nowrap;
          }

          .layout button {
            min-height: 40px;
          }
        }

        @media (max-width: 380px) {
          .layout > aside .nav {
            font-size: 11px;
            padding: 8px !important;
          }

          .stats {
            grid-template-columns: minmax(0, 1fr) !important;
          }

          .layout > main {
            padding-left: 9px !important;
            padding-right: 9px !important;
          }
        }
      `}</style>

      <aside>
        <div className="brand">
          <Activity />
          <span>
            DermaLens
            <small>RESEARCH PLATFORM</small>
          </span>
        </div>

        <p className="navhead">WORKSPACE</p>

        {navItems.map(item => {
          const Icon = item.icon

          return (
            <button
              key={item.id}
              type="button"
              className={`nav ${page === item.id ? 'active' : ''}`}
              onClick={() => {
                setPage(item.id)
                setError('')
              }}
            >
              <Icon size={15} />
              {item.label}
            </button>
          )
        })}

        <div className="sidefoot">
          <p>Signed in as</p>
          <strong>{user.name}</strong>
          <p>{user.email}</p>
          <button type="button" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </aside>

      <main>
        <header>
          DEEP LEARNING / IMAGE CLASSIFICATION
          <span>● API interface</span>
        </header>

        {page === 'analysis' && renderAnalysis()}
        {page === 'history' && renderHistory()}
        {page === 'overview' && renderOverview()}
        {page === 'performance' && renderPerformance()}
        {page === 'dataset' && renderDataset()}
        {page === 'profile' && renderProfile()}
        {page === 'about' && renderAbout()}
        {page === 'help' && renderHelp()}

        <footer>
          DERMALENS · ACADEMIC DEEP LEARNING PROJECT
          <span>Not for clinical use</span>
        </footer>
      </main>
    </div>
  )
}
