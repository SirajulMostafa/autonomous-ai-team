import React, { useState } from 'react';
import { Send, Sparkles, Eye } from 'lucide-react';
import type { Agent, Message } from '../types';

interface MeetingRoomProps {
  agents: Agent[];
  messages: Message[];
  onPostMessage: (content: string) => Promise<void>;
  onSendDirective: (goal: string) => Promise<void>;
  onInspectTask: (taskId: string) => void;
}

export function MeetingRoom({
  agents,
  messages,
  onPostMessage,
  onSendDirective,
  onInspectTask,
}: MeetingRoomProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  async function handleSend(asDirective: boolean) {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      if (asDirective) {
        await onSendDirective(clean);
      } else {
        await onPostMessage(clean);
      }
      setText('');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="meeting-layout">
      <section className="feed-card" aria-labelledby="meeting-heading">
        <div
          style={{
            padding: '16px 18px',
            borderBottom: '1px solid var(--border-hairline)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <h2 id="meeting-heading" style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800 }}>
              #engineering-floor
            </h2>
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              Live team handoffs, review alerts, and CEO sprint directives
            </span>
          </div>
          <span className="nav-badge">{messages.length} events</span>
        </div>

        <div className="feed-messages" role="log" aria-live="polite">
          {messages.map((msg) => (
            <article
              key={msg.id}
              className={`feed-item ${msg.type === 'directive' ? 'directive' : ''}`}
            >
              <div className="feed-item-head">
                <div>
                  <span className="feed-sender">{msg.senderName}</span>
                  <span className="feed-role">{msg.senderRole}</span>
                </div>
                <span className="feed-time">
                  {new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <div className="feed-body">{msg.content}</div>
              {msg.taskId && (
                <div style={{ marginTop: '4px' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onInspectTask(msg.taskId!)}
                  >
                    <Eye size={12} aria-hidden="true" />
                    Open Linked Task
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>

        <form
          className="feed-composer"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(false);
          }}
        >
          <label htmlFor="meeting-input" className="visually-hidden">
            Post update or sprint directive
          </label>
          <input
            id="meeting-input"
            type="text"
            className="text-control"
            style={{ flex: 1, minWidth: '220px' }}
            placeholder="Post a note to the team, or dispatch a goal as a parallel sprint..."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="submit"
            className="btn"
            disabled={sending || !text.trim()}
          >
            <Send size={14} aria-hidden="true" />
            Post Note
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={sending || !text.trim()}
            onClick={() => handleSend(true)}
          >
            <Sparkles size={14} aria-hidden="true" />
            Dispatch Sprint
          </button>
        </form>
      </section>

      <aside className="surface-card" aria-labelledby="attendance-heading">
        <h2 id="attendance-heading">Online Team Roster</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {agents.map((a) => (
            <div
              key={a.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                padding: '9px 10px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                <div className="avatar" data-accent={a.accent} style={{ width: '32px', height: '32px', fontSize: '0.75rem' }}>
                  {a.initials}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{a.name}</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>{a.role}</div>
                </div>
              </div>
              <span className={`status-pill ${a.status}`}>
                <span className="status-dot" aria-hidden="true" />
                {a.status === 'working' ? 'Working' : a.status === 'waiting_approval' ? 'Review' : 'Idle'}
              </span>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
