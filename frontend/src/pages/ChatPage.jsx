import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import './ChatPage.css'

const API_BASE = 'http://localhost:8000'

const SUGGESTIONS = [
    { icon: '📋', text: 'Types of leave for government employees', query: 'What are the different types of leave available to government employees?' },
    { icon: '📜', text: 'Pension rules under Punjab CSR', query: 'Explain pension rules under Punjab CSR' },
    { icon: '🎁', text: 'Rules on acceptance of gifts', query: 'What are the rules regarding acceptance of gifts by government employees?' },
    { icon: '💰', text: 'Pay fixation on promotion', query: 'How is pay fixation done on promotion?' },
]

// localStorage helpers
const loadConversations = () => {
    try {
        return JSON.parse(localStorage.getItem('csr_conversations') || '[]')
    } catch { return [] }
}

const saveConversations = (convos) => {
    localStorage.setItem('csr_conversations', JSON.stringify(convos))
}

const loadMessages = (id) => {
    try {
        return JSON.parse(localStorage.getItem(`csr_messages_${id}`) || '[]')
    } catch { return [] }
}

const saveMessages = (id, msgs) => {
    // Strip imageUrl (blob URLs) before saving — they won't survive refresh
    const cleaned = msgs.map(m => ({ ...m, imageUrl: undefined }))
    localStorage.setItem(`csr_messages_${id}`, JSON.stringify(cleaned))
}

export default function ChatPage() {
    const [activeConvoId, setActiveConvoId] = useState(() => {
        return localStorage.getItem('csr_active_convo') || null
    })
    const [messages, setMessages] = useState(() => {
        const id = localStorage.getItem('csr_active_convo')
        return id ? loadMessages(id) : []
    })
    const [input, setInput] = useState('')
    const [isLoading, setIsLoading] = useState(false)
    const [sidebarOpen, setSidebarOpen] = useState(true)
    const [conversations, setConversations] = useState(loadConversations)
    const [imageFile, setImageFile] = useState(null)
    const [imagePreview, setImagePreview] = useState(null)
    const [isRecording, setIsRecording] = useState(false)
    const [isTranscribing, setIsTranscribing] = useState(false)
    const messagesEndRef = useRef(null)
    const inputRef = useRef(null)
    const fileInputRef = useRef(null)
    const mediaRecorderRef = useRef(null)
    const audioChunksRef = useRef([])

    // Persist conversations list whenever it changes
    useEffect(() => {
        saveConversations(conversations)
    }, [conversations])

    // Persist messages whenever they change
    useEffect(() => {
        if (activeConvoId && messages.length > 0) {
            saveMessages(activeConvoId, messages)
        }
    }, [messages, activeConvoId])

    // Check for pending query from landing page
    useEffect(() => {
        const pending = sessionStorage.getItem('pendingQuery')
        const pendingImageData = sessionStorage.getItem('pendingImageData')
        const pendingImageName = sessionStorage.getItem('pendingImageName')

        if (pending) {
            sessionStorage.removeItem('pendingQuery')
            sessionStorage.removeItem('pendingImageData')
            sessionStorage.removeItem('pendingImageName')

            if (pendingImageData && pendingImageName) {
                // Convert base64 data URL back to a File object
                fetch(pendingImageData)
                    .then(res => res.blob())
                    .then(blob => {
                        const file = new File([blob], pendingImageName, { type: blob.type })
                        setImageFile(file)
                        setImagePreview(pendingImageData)
                        // Send after a tick so state is set
                        setTimeout(() => {
                            sendMessageWithImage(pending, file)
                        }, 100)
                    })
            } else {
                sendMessage(pending)
            }
        }
    }, [])

    // Auto-scroll to bottom
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }, [messages, isLoading])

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

    // Send a message with an explicit image file (for landing page passthrough)
    const sendMessageWithImage = async (text, file) => {
        if (isLoading) return
        setIsLoading(true)

        const userMsg = {
            role: 'user',
            content: text.trim() || '📷 [Image uploaded]',
            imageUrl: imagePreview || null,
        }
        setMessages(prev => [...prev, userMsg])
        setInput('')
        clearImage()

        if (messages.length === 0) {
            const title = text.trim() || '📷 Image upload'
            setConversations(prev => [
                { id: Date.now(), title: title.slice(0, 40) + (title.length > 40 ? '...' : '') },
                ...prev,
            ])
        }

        try {
            const formData = new FormData()
            formData.append('image', file)
            formData.append('message', text.trim())
            formData.append('history', JSON.stringify(messages))

            const res = await fetch(`${API_BASE}/api/chat-with-image`, {
                method: 'POST',
                body: formData,
            })
            if (!res.ok) throw new Error(`Server error: ${res.status}`)
            const data = await res.json()

            setMessages(prev => [...prev, {
                role: 'assistant',
                content: data.response,
                sources: data.sources,
            }])
        } catch (err) {
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: `⚠️ Sorry, I couldn't process your request. Error: ${err.message}`,
            }])
        }
        setIsLoading(false)
    }

    const sendMessage = async (text) => {
        if ((!text.trim() && !imageFile) || isLoading) return
        setIsLoading(true)

        const userMsg = {
            role: 'user',
            content: text.trim() || (imageFile ? '📷 [Image uploaded]' : ''),
            imageUrl: imagePreview || null,
        }
        const newMessages = [...messages, userMsg]
        setMessages(newMessages)
        setInput('')

        // Keep a reference to the current image before clearing
        const currentImageFile = imageFile
        const hadImage = !!imageFile
        clearImage()

        // Create new conversation on first message
        if (messages.length === 0) {
            const newId = String(Date.now())
            const title = text.trim() || '📷 Image upload'
            setActiveConvoId(newId)
            localStorage.setItem('csr_active_convo', newId)
            setConversations(prev => [
                { id: newId, title: title.slice(0, 40) + (title.length > 40 ? '...' : '') },
                ...prev,
            ])
        }

        try {
            let res

            if (hadImage && currentImageFile) {
                // Send image via FormData to OCR endpoint
                const formData = new FormData()
                formData.append('image', currentImageFile)
                formData.append('message', text.trim())
                formData.append('history', JSON.stringify(messages))

                res = await fetch(`${API_BASE}/api/chat-with-image`, {
                    method: 'POST',
                    body: formData,
                })
            } else {
                // Normal text-only chat
                res = await fetch(`${API_BASE}/api/chat`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        message: text.trim(),
                        history: messages,
                    }),
                })
            }

            if (!res.ok) throw new Error(`Server error: ${res.status}`)
            const data = await res.json()

            setMessages(prev => [...prev, {
                role: 'assistant',
                content: data.response,
                sources: data.sources,
            }])
        } catch (err) {
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: `⚠️ Sorry, I couldn't process your request. Please make sure the backend server is running at ${API_BASE}.\n\nError: ${err.message}`,
            }])
        }

        setIsLoading(false)
        inputRef.current?.focus()
    }

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            sendMessage(input)
        }
    }

    const handleNewChat = () => {
        setActiveConvoId(null)
        localStorage.removeItem('csr_active_convo')
        setMessages([])
        setInput('')
        clearImage()
        inputRef.current?.focus()
    }

    const switchConversation = (convoId) => {
        if (convoId === activeConvoId) return
        setActiveConvoId(convoId)
        localStorage.setItem('csr_active_convo', convoId)
        setMessages(loadMessages(convoId))
        setInput('')
        clearImage()
    }

    const deleteConversation = (e, convoId) => {
        e.stopPropagation()
        setConversations(prev => prev.filter(c => c.id !== convoId))
        localStorage.removeItem(`csr_messages_${convoId}`)
        if (activeConvoId === convoId) {
            setActiveConvoId(null)
            localStorage.removeItem('csr_active_convo')
            setMessages([])
        }
    }

    const toggleVoice = async () => {
        if (isRecording) {
            // Stop recording
            mediaRecorderRef.current?.stop()
            setIsRecording(false)
            return
        }

        // Start recording
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true })

            // Pick a supported mime type
            let mimeType = 'audio/webm;codecs=opus'
            if (!MediaRecorder.isTypeSupported(mimeType)) {
                mimeType = 'audio/webm'
            }
            if (!MediaRecorder.isTypeSupported(mimeType)) {
                mimeType = 'audio/ogg;codecs=opus'
            }
            if (!MediaRecorder.isTypeSupported(mimeType)) {
                mimeType = '' // let browser pick default
            }

            const options = mimeType ? { mimeType } : {}
            const mediaRecorder = new MediaRecorder(stream, options)
            mediaRecorderRef.current = mediaRecorder
            audioChunksRef.current = []

            console.log('[Voice] Recording with mimeType:', mediaRecorder.mimeType)

            mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0) audioChunksRef.current.push(e.data)
            }

            mediaRecorder.onstop = async () => {
                // Stop all tracks
                stream.getTracks().forEach(t => t.stop())

                const recordedMime = mediaRecorder.mimeType || 'audio/webm'
                const audioBlob = new Blob(audioChunksRef.current, { type: recordedMime })
                console.log('[Voice] Recorded blob:', audioBlob.size, 'bytes, type:', recordedMime)

                if (audioBlob.size < 100) {
                    console.warn('[Voice] Audio too small, skipping')
                    return
                }

                // Send to backend for transcription
                setIsTranscribing(true)
                try {
                    const formData = new FormData()
                    const ext = recordedMime.includes('ogg') ? 'ogg' : 'webm'
                    formData.append('audio', audioBlob, `recording.${ext}`)

                    const res = await fetch(`${API_BASE}/api/transcribe`, {
                        method: 'POST',
                        body: formData,
                    })

                    if (!res.ok) {
                        throw new Error(`Server error: ${res.status}`)
                    }

                    const data = await res.json()
                    console.log('[Voice] Transcription response:', data)

                    if (data.text) {
                        setInput(prev => (prev ? prev + ' ' : '') + data.text)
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

            mediaRecorder.start(250) // collect data every 250ms
            setIsRecording(true)
        } catch (err) {
            console.error('[Voice] Microphone access denied:', err)
            alert('Microphone access is required for voice input. Please allow microphone access and try again.')
        }
    }

    const showWelcome = messages.length === 0 && !isLoading

    return (
        <div className="app-layout">
            {/* Sidebar */}
            <aside className={`sidebar ${sidebarOpen ? '' : 'collapsed'}`}>
                <div className="sidebar-header">
                    <Link to="/" className="sidebar-logo">
                        <span className="logo-text">CSR</span>
                        <span className="logo-accent">Assistant</span>
                        <sup className="logo-ai">AI</sup>
                    </Link>
                    <button className="btn-new-chat" onClick={handleNewChat}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                        New Chat
                    </button>
                </div>
                <div className="sidebar-conversations">
                    {conversations.length === 0 && (
                        <div className="sidebar-empty">No conversations yet</div>
                    )}
                    {conversations.map((c) => (
                        <div
                            key={c.id}
                            className={`conversation-item ${c.id === activeConvoId ? 'active' : ''}`}
                            onClick={() => switchConversation(c.id)}
                        >
                            <span className="conversation-title">{c.title}</span>
                            <button
                                className="conversation-delete"
                                onClick={(e) => deleteConversation(e, c.id)}
                                title="Delete conversation"
                            >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                            </button>
                        </div>
                    ))}
                </div>
                <div className="sidebar-footer">
                    <div className="sidebar-footer-item">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="3" />
                            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
                        </svg>
                        Settings
                    </div>
                </div>
            </aside>

            {/* Main chat */}
            <main className="chat-main">
                {/* Top bar */}
                <div className="chat-topbar">
                    <button className="btn-toggle-sidebar" onClick={() => setSidebarOpen(!sidebarOpen)}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
                        </svg>
                    </button>
                    <div className="topbar-title">
                        <span className="topbar-model">Punjab CSR Assistant</span>
                        <span className="topbar-badge">Llama 3.3 70B</span>
                    </div>
                </div>

                {/* Messages */}
                <div className="chat-messages">
                    {showWelcome && (
                        <div className="welcome-state">
                            <div className="welcome-icon">✦</div>
                            <h2 className="welcome-title">How can I help you today?</h2>
                            <p className="welcome-subtitle">
                                Ask about Punjab Civil Services Rules — leave, pension, conduct, pay fixation, and more.
                            </p>
                            <div className="welcome-suggestions">
                                {SUGGESTIONS.map((s) => (
                                    <button
                                        key={s.text}
                                        className="suggestion-card"
                                        onClick={() => sendMessage(s.query)}
                                    >
                                        <span className="suggestion-icon">{s.icon}</span>
                                        <span className="suggestion-text">{s.text}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {messages.map((msg, i) => (
                        <MessageBubble key={i} message={msg} />
                    ))}

                    {isLoading && (
                        <div className="message-row assistant">
                            <div className="message-avatar assistant-avatar">AI</div>
                            <div className="message-content">
                                <div className="typing-indicator">
                                    <div className="typing-dot" />
                                    <div className="typing-dot" />
                                    <div className="typing-dot" />
                                </div>
                            </div>
                        </div>
                    )}

                    <div ref={messagesEndRef} />
                </div>

                {/* Input bar */}
                <div className="chat-input-bar">
                    {/* Image preview strip */}
                    {imagePreview && (
                        <div className="image-preview-strip">
                            <div className="image-preview-item">
                                <img src={imagePreview} alt="Preview" className="image-preview-thumb" />
                                <div className="image-preview-info">
                                    <span className="image-preview-name">{imageFile?.name}</span>
                                    <span className="image-preview-size">
                                        {imageFile ? (imageFile.size / 1024).toFixed(1) + ' KB' : ''}
                                    </span>
                                </div>
                                <button className="image-preview-remove" onClick={clearImage} title="Remove image">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="18" y1="6" x2="6" y2="18" />
                                        <line x1="6" y1="6" x2="18" y2="18" />
                                    </svg>
                                </button>
                            </div>
                        </div>
                    )}
                    <div className="input-container">
                        <input
                            type="file"
                            ref={fileInputRef}
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={handleImageSelect}
                        />
                        <button
                            className={`btn-attach-chat ${imageFile ? 'has-image' : ''}`}
                            title="Attach image"
                            onClick={() => fileInputRef.current?.click()}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                            </svg>
                        </button>
                        <textarea
                            ref={inputRef}
                            className="chat-textarea"
                            placeholder={imageFile ? 'Ask a question about this image...' : 'Ask about Punjab CSR...'}
                            rows={1}
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={handleKeyDown}
                            onInput={(e) => {
                                e.target.style.height = 'auto'
                                e.target.style.height = e.target.scrollHeight + 'px'
                            }}
                        />
                        <button
                            className="btn-send-chat"
                            onClick={() => sendMessage(input)}
                            disabled={(!input.trim() && !imageFile) || isLoading}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="22" y1="2" x2="11" y2="13" />
                                <polygon points="22 2 15 22 11 13 2 9 22 2" />
                            </svg>
                        </button>
                        <button
                            className={`btn-voice-chat ${isRecording ? 'recording' : ''} ${isTranscribing ? 'transcribing' : ''}`}
                            onClick={toggleVoice}
                            disabled={isLoading || isTranscribing}
                            title={isRecording ? 'Stop recording' : isTranscribing ? 'Transcribing...' : 'Voice input'}
                        >
                            {isTranscribing ? (
                                <div className="voice-spinner" />
                            ) : (
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
                                    <path d="M19 10v2a7 7 0 01-14 0v-2" />
                                    <line x1="12" y1="19" x2="12" y2="23" />
                                    <line x1="8" y1="23" x2="16" y2="23" />
                                </svg>
                            )}
                        </button>
                    </div>
                    <p className="input-disclaimer">CSR Assistant can make mistakes. Verify important rule references.</p>
                </div>
            </main>
        </div>
    )
}

/* ---------- Message Bubble Component ---------- */
function MessageBubble({ message }) {
    const isUser = message.role === 'user'

    const formatContent = (text) => {
        let html = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
        html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        html = html.replace(/^(\d+)\.\s+(.+)$/gm, '<div style="margin:4px 0;padding-left:8px">$1. $2</div>')
        html = html.replace(/\n/g, '<br>')
        return html
    }

    // Deduplicate sources
    const uniqueSources = message.sources
        ? message.sources.filter((s, i, arr) =>
            arr.findIndex(x => x.source === s.source && x.page === s.page) === i
        )
        : []

    return (
        <div className={`message-row ${message.role}`}>
            {!isUser && <div className="message-avatar assistant-avatar">AI</div>}
            <div className="message-content">
                {/* Image thumbnail for user messages */}
                {isUser && message.imageUrl && (
                    <div className="message-image-container">
                        <img src={message.imageUrl} alt="Uploaded" className="message-image" />
                    </div>
                )}
                <div
                    className="message-bubble"
                    dangerouslySetInnerHTML={{ __html: formatContent(message.content) }}
                />
                {uniqueSources.length > 0 && (
                    <div className="sources-container">
                        <div className="sources-title">📚 Sources</div>
                        {uniqueSources.map((s, i) => (
                            <div key={i} className="source-item">
                                <span className="source-badge">p.{s.page}</span>
                                <span>{s.source}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
            {isUser && <div className="message-avatar user-avatar">U</div>}
        </div>
    )
}
