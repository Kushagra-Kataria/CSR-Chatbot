import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import './LandingPage.css'

const API_BASE = 'http://localhost:8000'

const QUICK_ACTIONS = [
    { icon: '⚖️', label: 'Leave Rules', query: 'What are the leave rules for government employees?' },
    { icon: '📜', label: 'Pension Guide', query: 'Explain pension rules under Punjab CSR' },
    { icon: '✅', label: 'Conduct Rules', query: 'What are the conduct rules for civil servants?' },
    { icon: '📊', label: 'Pay Fixation', query: 'How is pay fixation done on promotion?' },
]

const FLOATING_TAGS = [
    { icon: '💬', label: 'Leave Rules', position: 'tag-left-top' },
    { icon: '🛡️', label: 'Trusted Legal', position: 'tag-right-top' },
    { icon: '📋', label: 'Conduct Rules', position: 'tag-left-bottom' },
    { icon: '📄', label: 'Document', position: 'tag-right-bottom' },
]

export default function LandingPage() {
    const [inputValue, setInputValue] = useState('')
    const [imageFile, setImageFile] = useState(null)
    const [imagePreview, setImagePreview] = useState(null)
    const [isRecording, setIsRecording] = useState(false)
    const [isTranscribing, setIsTranscribing] = useState(false)
    const navigate = useNavigate()
    const inputRef = useRef(null)
    const fileInputRef = useRef(null)
    const mediaRecorderRef = useRef(null)
    const audioChunksRef = useRef([])

    const handleSend = (query) => {
        const text = query || inputValue
        if (!text.trim() && !imageFile) return

        if (imageFile) {
            // Store image data in sessionStorage for the chat page
            sessionStorage.setItem('pendingQuery', text.trim() || '📷 [Image uploaded]')
            sessionStorage.setItem('pendingImageName', imageFile.name)

            // Read file as base64 to pass to chat page
            const reader = new FileReader()
            reader.onload = () => {
                sessionStorage.setItem('pendingImageData', reader.result)
                navigate('/chat')
            }
            reader.readAsDataURL(imageFile)
            return
        }

        sessionStorage.setItem('pendingQuery', text.trim())
        navigate('/chat')
    }

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            handleSend()
        }
    }

    const scrollToChat = () => {
        document.getElementById('chatCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        setTimeout(() => inputRef.current?.focus(), 600)
    }

    const handleImageSelect = (e) => {
        const file = e.target.files?.[0]
        if (!file) return
        if (!file.type.startsWith('image/')) {
            alert('Please select an image file (PNG, JPG, TIFF, BMP).')
            return
        }
        setImageFile(file)
        setImagePreview(URL.createObjectURL(file))
    }

    const clearImage = () => {
        setImageFile(null)
        if (imagePreview) URL.revokeObjectURL(imagePreview)
        setImagePreview(null)
        if (fileInputRef.current) fileInputRef.current.value = ''
    }

    const toggleVoice = async () => {
        if (isRecording) {
            mediaRecorderRef.current?.stop()
            setIsRecording(false)
            return
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true })

            let mimeType = 'audio/webm;codecs=opus'
            if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'audio/webm'
            if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'audio/ogg;codecs=opus'
            if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = ''

            const options = mimeType ? { mimeType } : {}
            const mediaRecorder = new MediaRecorder(stream, options)
            mediaRecorderRef.current = mediaRecorder
            audioChunksRef.current = []

            mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0) audioChunksRef.current.push(e.data)
            }

            mediaRecorder.onstop = async () => {
                stream.getTracks().forEach(t => t.stop())

                const recordedMime = mediaRecorder.mimeType || 'audio/webm'
                const audioBlob = new Blob(audioChunksRef.current, { type: recordedMime })

                if (audioBlob.size < 100) return

                setIsTranscribing(true)
                try {
                    const formData = new FormData()
                    const ext = recordedMime.includes('ogg') ? 'ogg' : 'webm'
                    formData.append('audio', audioBlob, `recording.${ext}`)

                    const res = await fetch(`${API_BASE}/api/transcribe`, {
                        method: 'POST',
                        body: formData,
                    })

                    if (!res.ok) throw new Error(`Server error: ${res.status}`)

                    const data = await res.json()
                    if (data.text) {
                        setInputValue(prev => (prev ? prev + ' ' : '') + data.text)
                        inputRef.current?.focus()
                    } else if (data.error) {
                        alert(`Voice transcription error: ${data.error}`)
                    }
                } catch (err) {
                    console.error('[Voice] Transcription failed:', err)
                    alert(`Voice transcription failed: ${err.message}`)
                } finally {
                    setIsTranscribing(false)
                }
            }

            mediaRecorder.start(250)
            setIsRecording(true)
        } catch (err) {
            console.error('[Voice] Microphone access denied:', err)
            alert('Microphone access is required for voice input. Please allow microphone access and try again.')
        }
    }

    return (
        <div className="landing">
            {/* Navbar */}
            <nav className="navbar">
                <div className="nav-container">
                    <a href="/" className="nav-logo">
                        <span className="logo-text">CSR</span>
                        <span className="logo-accent">Assistant</span>
                        <sup className="logo-ai">AI</sup>
                    </a>
                    <div className="nav-links">
                        <a href="#" className="nav-link active">Home</a>
                        <a href="#features" className="nav-link">Features</a>
                        <a href="#about" className="nav-link">About</a>
                        <a href="#faq" className="nav-link">FAQ</a>
                    </div>
                    <button className="btn-signin">Sign In</button>
                </div>
            </nav>

            {/* Hero */}
            <main className="hero">
                <div className="aurora-bg">
                    <div className="aurora-glow aurora-glow-1" />
                    <div className="aurora-glow aurora-glow-2" />
                    <div className="aurora-glow aurora-glow-3" />
                </div>

                <div className="hero-content">
                    <h1 className="hero-title">
                        <span className="title-gradient">Tools</span> for the civil servants
                        <br />of <span className="title-gradient">tomorrow</span>
                    </h1>
                    <p className="hero-subtitle">
                        Research you can trust—backed by Punjab Civil Services Rules.
                        <br />Answers you can rely on, from first query to final reference.
                    </p>
                    <button className="btn-get-started" onClick={scrollToChat}>
                        Get Started
                    </button>
                </div>

                {/* Chat Section */}
                <div className="chat-section">
                    <div className="chat-card" id="chatCard">
                        {/* Image preview */}
                        {imagePreview && (
                            <div className="landing-image-preview">
                                <img src={imagePreview} alt="Preview" className="landing-preview-thumb" />
                                <div className="landing-preview-info">
                                    <span className="landing-preview-name">{imageFile?.name}</span>
                                    <span className="landing-preview-size">
                                        {imageFile ? (imageFile.size / 1024).toFixed(1) + ' KB' : ''}
                                    </span>
                                </div>
                                <button className="landing-preview-remove" onClick={clearImage} title="Remove image">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="18" y1="6" x2="6" y2="18" />
                                        <line x1="6" y1="6" x2="18" y2="18" />
                                    </svg>
                                </button>
                            </div>
                        )}
                        <div className="chat-input-area">
                            <div className="sparkle-icon">✦</div>
                            <textarea
                                ref={inputRef}
                                className="chat-input"
                                placeholder={imageFile ? 'Ask about this image...' : 'Ask Anything...'}
                                rows={1}
                                value={inputValue}
                                onChange={(e) => setInputValue(e.target.value)}
                                onKeyDown={handleKeyDown}
                                onInput={(e) => {
                                    e.target.style.height = 'auto'
                                    e.target.style.height = e.target.scrollHeight + 'px'
                                }}
                            />
                        </div>
                        <div className="chat-input-footer">
                            <div className="footer-left-actions">
                                <input
                                    type="file"
                                    ref={fileInputRef}
                                    accept="image/*"
                                    style={{ display: 'none' }}
                                    onChange={handleImageSelect}
                                />
                                <button
                                    className={`btn-attach ${imageFile ? 'has-image' : ''}`}
                                    title="Attach image"
                                    onClick={() => fileInputRef.current?.click()}
                                >
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                                    </svg>
                                </button>
                            </div>
                            <div className="footer-right-actions">
                                <button
                                    className={`btn-voice-landing ${isRecording ? 'recording' : ''} ${isTranscribing ? 'transcribing' : ''}`}
                                    onClick={toggleVoice}
                                    disabled={isTranscribing}
                                    title={isRecording ? 'Stop recording' : isTranscribing ? 'Transcribing...' : 'Voice input'}
                                >
                                    {isTranscribing ? (
                                        <div className="voice-spinner-landing" />
                                    ) : (
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
                                            <path d="M19 10v2a7 7 0 01-14 0v-2" />
                                            <line x1="12" y1="19" x2="12" y2="23" />
                                            <line x1="8" y1="23" x2="16" y2="23" />
                                        </svg>
                                    )}
                                </button>
                                <button className="btn-send" onClick={() => handleSend()} title="Send message">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="22" y1="2" x2="11" y2="13" />
                                        <polygon points="22 2 15 22 11 13 2 9 22 2" />
                                    </svg>
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="quick-actions">
                        {QUICK_ACTIONS.map((action) => (
                            <button
                                key={action.label}
                                className="chip"
                                onClick={() => handleSend(action.query)}
                            >
                                <span className="chip-icon">{action.icon}</span>
                                {action.label}
                            </button>
                        ))}
                    </div>
                </div>
            </main>
        </div>
    )
}
