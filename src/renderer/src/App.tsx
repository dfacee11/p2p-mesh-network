import { useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'

interface Neighbor {
  id: string
  latency: number
  ip: string
}

interface DMMessage {
  from: string
  text: string
  timestamp: number
  direction: 'in' | 'out'
}

interface ChatMessages {
  [peerId: string]: DMMessage[]
}

// Custom Title Bar Component
function TitleBar(): ReactElement {
  const _handleMinimize = (): void => {
    if (typeof window.windowControl !== 'undefined') {
      window.windowControl.minimize()
    }
  }

  const _handleMaximize = (): void => {
    if (typeof window.windowControl !== 'undefined') {
      window.windowControl.maximize()
    }
  }

  const _handleClose = (): void => {
    if (typeof window.windowControl !== 'undefined') {
      window.windowControl.close()
    }
  }

  return (
    <div
      className="h-10 bg-red-500 flex items-center text-center justify-between px-4 select-none"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* App Title */}
      <div className="gap-2 text-white font-semibold ">
        {/*<text className="text-center">🌐 P2P Mesh Messenger</text>*/}
      </div>

      {/* Window Controls */}
      <div
        className="flex items-center gap-1"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        {/* Minimize Button */}
        {/*<button
          onClick={handleMinimize}
          className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-all"
        >
          <svg
            width="12"
            height="2"
            viewBox="0 0 12 2"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect width="12" height="2" rx="1" fill="currentColor" />
          </svg>
        </button>*}

        {/* Maximize Button */}
        {/*<button
          onClick={handleMaximize}
          className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-all"
        >
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect
              x="0.5"
              y="0.5"
              width="9"
              height="9"
              rx="1.5"
              stroke="currentColor"
              fill="none"
            />
          </svg>
        </button>*/}

        {/* Close Button */}
        {/*<button
          onClick={handleClose}
          className="w-8 h-8 rounded-lg bg-white/10 hover:bg-red-700 flex items-center justify-center text-white transition-all"
        >
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M1 1L9 9M9 1L1 9"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>*/}
      </div>
    </div>
  )
}

function App(): ReactElement {
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // P2P State
  const [myId, setMyId] = useState<string>('')
  const [neighbors, setNeighbors] = useState<Neighbor[]>([])
  const [chatMessages, setChatMessages] = useState<ChatMessages>({})
  const [selectedPeer, setSelectedPeer] = useState<string | null>(null)
  const [messageText, setMessageText] = useState<string>('')

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages, selectedPeer])

  // Initialize P2P listeners
  useEffect(() => {
    if (typeof window.p2p === 'undefined') {
      console.warn('P2P API not available (running outside Electron?)')
      return
    }

    // Get my ID
    window.p2p.getMyId().then((id) => {
      setMyId(id)
    })

    // Listen for neighbor updates
    const unsubNeighbors = window.p2p.onNeighbors((n) => {
      setNeighbors(n)
    })

    // Listen for DMs
    const unsubDM = window.p2p.onDM((msg) => {
      setChatMessages((prev) => ({
        ...prev,
        [msg.from]: [...(prev[msg.from] || []), { ...msg, direction: 'in' as const }]
      }))
    })

    // Initial neighbors fetch
    window.p2p.getNeighbors().then(setNeighbors)

    return () => {
      unsubNeighbors()
      unsubDM()
    }
  }, [])

  const handleSendMessage = (): void => {
    if (!selectedPeer || !messageText.trim()) return

    window.p2p.sendDM(selectedPeer, messageText)
    setChatMessages((prev) => ({
      ...prev,
      [selectedPeer]: [
        ...(prev[selectedPeer] || []),
        {
          from: myId,
          text: messageText,
          timestamp: Date.now(),
          direction: 'out' as const
        }
      ]
    }))
    setMessageText('')
  }

  const currentMessages = selectedPeer ? chatMessages[selectedPeer] || [] : []
  const selectedNeighbor = neighbors.find((n) => n.id === selectedPeer)

  return (
    <div className="flex flex-col h-screen bg-white text-gray-800 rounded-2xl overflow-hidden shadow-xl">
      {/* Custom Title Bar */}
      <TitleBar />

      {/* Main Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar - Contacts */}
        <div className="w-72 flex flex-col bg-gray-50 border-r border-gray-200">
          {/* Sidebar Header */}
          <div className="p-4 border-b border-gray-200 bg-red-500">
            <h2 className="text-lg font-semibold text-white">Контакты</h2>
            <div className="mt-2 text-xs text-red-100 font-mono">ID: {myId || '...'}</div>
          </div>

          {/* Contacts List */}
          <div className="flex-1 overflow-y-auto bg-white">
            {neighbors.length === 0 ? (
              <div className="p-4 text-center">
                <div className="w-8 h-8 border-2 border-red-400 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                <div className="text-gray-500 text-sm">Поиск устройств...</div>
              </div>
            ) : (
              <div className="py-2">
                {neighbors
                  .sort((a, b) => a.latency - b.latency)
                  .map((neighbor) => (
                    <button
                      key={neighbor.id}
                      onClick={() => setSelectedPeer(neighbor.id)}
                      className={`w-full px-4 py-3 flex items-center gap-3 transition-all rounded-xl mx-1 ${
                        selectedPeer === neighbor.id
                          ? 'bg-red-50 border-l-4 border-red-500'
                          : 'hover:bg-gray-100 border-l-4 border-transparent'
                      }`}
                    >
                      {/* Avatar */}
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-red-400 to-red-600 flex items-center justify-center text-white font-bold shadow-md">
                        {neighbor.id.charAt(0).toUpperCase()}
                      </div>
                      {/* Info */}
                      <div className="flex-1 text-left">
                        <div className="font-medium text-gray-800">Peer {neighbor.id}</div>
                        <div className="text-xs text-gray-500">{neighbor.ip}</div>
                      </div>
                      {/* Online indicator */}
                      <div className="w-2 h-2 rounded-full bg-green-500"></div>
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Sidebar Footer - Connection Status */}
          <div className="p-4 border-t border-gray-200 bg-gray-50">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
              <span className="text-sm text-gray-600">{neighbors.length} подключено</span>
            </div>
          </div>
        </div>

        {/* Main Chat Area */}
        <div className="flex-1 flex flex-col bg-white">
          {selectedPeer ? (
            <>
              {/* Chat Header */}
              <div className="px-6 py-4 bg-red-500 border-b border-red-400 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {/* Avatar */}
                  <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-white font-bold shadow-md">
                    {selectedPeer.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="font-semibold text-white">Peer {selectedPeer}</div>
                    <div className="text-xs text-red-100">в сети</div>
                  </div>
                </div>
                {/* Connection Info */}
                <div className="flex items-center gap-4 text-sm">
                  <div className="flex items-center gap-2 text-red-100">
                    <span>Задержка:</span>
                    <span className="text-white font-mono font-semibold">
                      {selectedNeighbor?.latency || 0}ms
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-red-100">
                    <span>IP:</span>
                    <span className="text-white font-mono">{selectedNeighbor?.ip || '...'}</span>
                  </div>
                </div>
              </div>

              {/* Messages Area */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-gray-50">
                {currentMessages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-gray-400">
                    <div className="text-5xl mb-4">💬</div>
                    <div className="text-lg text-gray-600">Нет сообщений</div>
                    <div className="text-sm mt-1">Начните общение с этим пользователем</div>
                  </div>
                ) : (
                  currentMessages.map((msg, i) => (
                    <div
                      key={i}
                      className={`flex ${msg.direction === 'out' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[60%] rounded-2xl px-4 py-3 shadow-sm ${
                          msg.direction === 'out'
                            ? 'bg-red-500 text-white rounded-br-md'
                            : 'bg-white text-gray-800 border border-gray-200 rounded-bl-md'
                        }`}
                      >
                        <div className="break-words">{msg.text}</div>
                        <div
                          className={`text-xs mt-1 ${
                            msg.direction === 'out' ? 'text-red-100' : 'text-gray-400'
                          }`}
                        >
                          {new Date(msg.timestamp).toLocaleTimeString('ru-RU', {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </div>
                      </div>
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Message Input */}
              <div className="p-4 bg-white border-t border-gray-200">
                <div className="flex gap-3">
                  <input
                    type="text"
                    placeholder="Введите сообщение..."
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                    className="flex-1 px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent transition-all"
                  />
                  <button
                    onClick={handleSendMessage}
                    disabled={!messageText.trim()}
                    className="px-6 py-3 bg-red-500 hover:bg-red-600 disabled:bg-gray-300 disabled:cursor-not-allowed rounded-xl text-white font-medium transition-all shadow-md hover:shadow-lg"
                  >
                    Отправить
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* No Chat Selected */
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 bg-gray-50">
              <div className="text-7xl mb-6">🌐</div>
              <div className="text-2xl font-semibold text-gray-700">P2P Mesh Messenger</div>
              <div className="text-gray-500 mt-2">Выберите контакт для начала общения</div>
              <div className="mt-8 text-sm text-gray-500">
                My ID: <span className="font-mono text-red-500">{myId || '...'}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default App
