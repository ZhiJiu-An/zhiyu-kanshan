/**
 * 和看山聊天：左侧会话列表、右侧消息与输入。
 * 生成过程由 stores/chat 驱动，这里只负责布局、引导与滚动。
 */

import type { KnowledgeCard } from '@shared/types'
import { PanelLeft, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type Conversation, db } from '@/db'
import { useChat } from '@/stores/chat'
import CardPicker from '../chat/CardPicker'
import ChatComposer from '../chat/ChatComposer'
import ChatMessageItem from '../chat/ChatMessageItem'
import ConfirmDialog from '../chat/ConfirmDialog'
import ConversationList from '../chat/ConversationList'

interface Props {
  notify: (text: string) => void
  /** 未配置模型时跳到设置页的模型标签 */
  onConfigure: () => void
}

interface BackendConfig {
  demoMode?: boolean
  hasLlmKey?: boolean
  llm?: { provider?: string; baseUrl?: string; model?: string }
}

const SUGGESTIONS = ['今天适合读点什么？', '帮我把这张卡讲得更简单', '我想系统了解一个陌生领域']

export default function ChatPage({ notify, onConfigure }: Props) {
  const conversations = useChat((s) => s.conversations)
  const currentId = useChat((s) => s.currentId)
  const messages = useChat((s) => s.messages)
  const streaming = useChat((s) => s.streaming)
  const searching = useChat((s) => s.searching)
  const searchNote = useChat((s) => s.searchNote)

  const [input, setInput] = useState('')
  const [model, setModel] = useState('')
  const [ready, setReady] = useState(false)
  const [checked, setChecked] = useState(false)
  const [sideOpen, setSideOpen] = useState(false)
  /** 知识卡选择器是否展开 */
  const [pickerOpen, setPickerOpen] = useState(false)
  /** 已引用卡的完整数据，用于输入区上方的 chip */
  const [refCards, setRefCards] = useState<KnowledgeCard[]>([])
  /** 待删除的会话：用应用内弹窗二次确认，不用 Electron 原生 confirm */
  const [toDelete, setToDelete] = useState<Conversation | null>(null)
  /** 浏览器预览与桌面端各有自己的本地库，数据本来就不互通 */
  const isDesktop = typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron')

  const scrollRef = useRef<HTMLDivElement>(null)
  /** 每个会话记住自己滚到哪，切回来不跳 */
  const scrollMap = useRef<Record<string, number>>({})
  const stickToBottom = useRef(true)
  const prevId = useRef<string | null>(null)

  useEffect(() => {
    void (async () => {
      await useChat.getState().load()
      try {
        const cfg = (await window.api.getConfig()) as BackendConfig
        const llm = cfg.llm ?? {}
        // 演示模式下主进程会返回固定文本，不需要真实 Key
        const ok =
          Boolean(cfg.demoMode) ||
          (Boolean(llm.baseUrl) &&
            Boolean(llm.model) &&
            (llm.provider === 'ollama' || Boolean(cfg.hasLlmKey)))
        setReady(ok)
        setModel(llm.model ?? '')
      } catch {
        setReady(false)
      } finally {
        setChecked(true)
      }
    })()
  }, [])

  // 切换会话：先收起抽屉，再把滚动位置恢复到该会话上次停留处
  useEffect(() => {
    if (prevId.current && prevId.current !== currentId) {
      const el = scrollRef.current
      if (el) scrollMap.current[prevId.current] = el.scrollTop
    }
    prevId.current = currentId
    stickToBottom.current = true
    requestAnimationFrame(() => {
      const el = scrollRef.current
      if (!el) return
      el.scrollTop = scrollMap.current[currentId ?? ''] ?? el.scrollHeight
    })
  }, [currentId])

  // 新内容进来：只有本来就贴在底部时才跟随，避免打断向上的阅读
  // biome-ignore lint/correctness/useExhaustiveDependencies: 消息变化即触发滚动，currentId 只用于取容器
  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const current = conversations.find((c) => c.id === currentId) ?? null
  const cardIds = current?.cardIds ?? []
  /** 引用列表用 join 后的字符串做依赖，避免数组每次都是新引用 */
  const cardKey = cardIds.join(',')

  // 会话里只存了卡的 id，这里补上标题等内容用于展示；卡被删掉就跳过
  useEffect(() => {
    const ids = cardKey ? cardKey.split(',') : []
    if (ids.length === 0) {
      setRefCards([])
      return
    }
    let live = true
    void Promise.all(ids.map((id) => db.cards.get(id))).then((rows) => {
      if (live) setRefCards(rows.filter((c): c is KnowledgeCard => Boolean(c)))
    })
    return () => {
      live = false
    }
  }, [cardKey])

  const toggleCard = (id: string) => {
    const next = cardIds.includes(id) ? cardIds.filter((x) => x !== id) : [...cardIds, id]
    void useChat.getState().setCardRefs(next)
  }

  const removeCard = (id: string) => {
    void useChat.getState().setCardRefs(cardIds.filter((x) => x !== id))
  }

  const create = () => {
    void useChat.getState().createConversation()
    setSideOpen(false)
    setPickerOpen(false)
  }

  const select = (id: string) => {
    void useChat.getState().selectConversation(id)
    setSideOpen(false)
    setPickerOpen(false)
  }

  const rename = (id: string, title: string) => {
    void useChat
      .getState()
      .renameConversation(id, title)
      .then((ok) => {
        if (!ok) notify('会话标题不能为空')
      })
  }

  const remove = (id: string) => {
    setToDelete(conversations.find((c) => c.id === id) ?? null)
  }

  const confirmDelete = () => {
    if (!toDelete) return
    void useChat.getState().deleteConversation(toDelete.id)
    setToDelete(null)
  }

  const send = async () => {
    if (!ready) {
      notify('先去设置里配置模型')
      return
    }
    const text = input
    setInput('')
    const r = await useChat.getState().sendMessage(text)
    if (r === 'empty') setInput(text)
    else if (r === 'busy') notify('上一条还在生成，先等它结束或点停止')
  }

  const retry = useCallback(
    (id: string) => {
      void useChat
        .getState()
        .retry(id)
        .then((r) => {
          if (r === 'busy') notify('上一条还在生成，先等它结束或点停止')
        })
    },
    [notify]
  )

  const acceptMemory = useCallback(
    (id: string) => {
      void useChat
        .getState()
        .acceptMemoryOffer(id)
        .then((ok) => {
          if (ok) notify('记住了')
        })
    },
    [notify]
  )
  const dismissMemory = useCallback((id: string) => {
    void useChat.getState().dismissMemoryOffer(id)
  }, [])

  const hint = !checked
    ? '正在读取模型配置…'
    : !ready
      ? '还没配置模型，暂时不能发送。'
      : streaming
        ? '看山正在回答，可以随时点停止。'
        : searching
          ? '正在查全网资料…'
          : searchNote
            ? `${searchNote}，这次先基于已有内容回答。`
            : 'Enter 发送，Shift + Enter 换行。'

  return (
    <div className="chat-page">
      <aside className={`chat-side ${sideOpen ? 'open' : ''}`}>
        <ConversationList
          conversations={conversations}
          currentId={currentId}
          onSelect={select}
          onCreate={create}
          onRename={rename}
          onDelete={remove}
        />
      </aside>
      {sideOpen && (
        <button
          type="button"
          className="chat-scrim"
          onClick={() => setSideOpen(false)}
          aria-label="收起会话列表"
        />
      )}

      <section className="chat-main">
        <header className="chat-head">
          <button
            type="button"
            className="icon-button chat-side-toggle"
            onClick={() => setSideOpen(true)}
            aria-label="打开会话列表"
          >
            <PanelLeft size={18} />
          </button>
          <div className="chat-head-copy">
            <h1>和看山聊天</h1>
            <small>
              {current?.title ?? '新对话'}
              {model ? ` · ${model}` : ''}
            </small>
          </div>
        </header>

        <div
          className="chat-scroll"
          ref={scrollRef}
          onScroll={() => {
            const el = scrollRef.current
            if (!el) return
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
            if (currentId) scrollMap.current[currentId] = el.scrollTop
          }}
        >
          {!isDesktop && (
            <p className="chat-web-note">
              浏览器预览的对话只存在这个浏览器里，和桌面端不互通；需要搬运请用设置里的备份导出 / 导入。
            </p>
          )}
          {messages.length === 0 ? (
            <div className="chat-welcome">
              <span className="chat-welcome-icon">
                <Sparkles size={20} />
              </span>
              <h2>想聊点什么？</h2>
              <p>这里和「发现与问答」不一样：那边是查资料，这里是把一件事聊透。</p>
              <div className="chat-suggestions">
                {SUGGESTIONS.map((s) => (
                  <button type="button" key={s} onClick={() => setInput(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="chat-messages">
              {messages.map((m) => (
                <ChatMessageItem
                  key={m.id}
                  message={m}
                  onRetry={retry}
                  onAcceptMemory={acceptMemory}
                  onDismissMemory={dismissMemory}
                />
              ))}
            </div>
          )}

          {checked && !ready && (
            <div className="chat-guide">
              <div>
                <strong>还没有可用的模型</strong>
                <p>填好端点和 Key 之后，这里就能逐字回答你了。</p>
              </div>
              <button type="button" className="button primary" onClick={onConfigure}>
                去设置里配置模型
              </button>
            </div>
          )}
        </div>

        {pickerOpen && (
          <div className="chat-picker">
            <CardPicker selected={cardIds} onToggle={toggleCard} onClose={() => setPickerOpen(false)} />
          </div>
        )}

        <ChatComposer
          value={input}
          onChange={setInput}
          onSend={() => void send()}
          onStop={() => void useChat.getState().stopGenerating()}
          streaming={streaming}
          searching={searching}
          canSend={ready && checked}
          hint={hint}
          cards={refCards}
          onRemoveCard={removeCard}
          pickerOpen={pickerOpen}
          onTogglePicker={() => setPickerOpen((v) => !v)}
          webSearch={Boolean(current?.webSearch)}
          onToggleWebSearch={(on) => void useChat.getState().setWebSearch(on)}
        />
      </section>

      {toDelete && (
        <ConfirmDialog
          title={`删除「${toDelete.title}」？`}
          desc="这个对话里的消息会一并删除，无法恢复。"
          confirmText="删除对话"
          onCancel={() => setToDelete(null)}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  )
}
