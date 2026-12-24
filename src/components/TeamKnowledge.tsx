import React, { useState } from 'react';
import { UserPlus, BookOpen, Trash2, Plus } from 'lucide-react';
import type { Agent, KnowledgeDoc } from '../types';

interface TeamKnowledgeProps {
  agents: Agent[];
  knowledgeDocs: KnowledgeDoc[];
  onAddAgent: (payload: {
    name: string;
    role: string;
    department: string;
    desk: string;
    accent: string;
    specialty: string;
    systemPrompt: string;
    skills: string[];
  }) => Promise<void>;
  onDeleteAgent: (id: string) => Promise<void>;
  onAddDoc: (payload: { title: string; category: string; content: string }) => Promise<void>;
  onDeleteDoc: (id: string) => Promise<void>;
}

export function TeamKnowledge({
  agents,
  knowledgeDocs,
  onAddAgent,
  onDeleteAgent,
  onAddDoc,
  onDeleteDoc,
}: TeamKnowledgeProps) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [department, setDepartment] = useState('Engineering');
  const [skillsText, setSkillsText] = useState('TypeScript, APIs, Testing');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [accent, setAccent] = useState('teal');

  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState('Engineering');
  const [docContent, setDocContent] = useState('');

  async function handleHire(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !role.trim()) return;
    await onAddAgent({
      name: name.trim(),
      role: role.trim(),
      department,
      desk: `Bay E${agents.length + 1}`,
      accent,
      specialty: skillsText.trim() || role.trim(),
      systemPrompt:
        systemPrompt.trim() ||
        `You are ${name.trim()}, ${role.trim()} in ${department}. Deliver clean, tested software engineering outputs.`,
      skills: skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setName('');
    setRole('');
    setSystemPrompt('');
  }

  async function handleAddDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docTitle.trim() || !docContent.trim()) return;
    await onAddDoc({
      title: docTitle.trim(),
      category: docCategory,
      content: docContent.trim(),
    });
    setDocTitle('');
    setDocContent('');
  }

  return (
    <div className="two-col-grid">
      <section className="surface-card" aria-labelledby="hire-heading">
        <h2 id="hire-heading" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <UserPlus size={18} aria-hidden="true" />
          Engineering Roster ({agents.length})
        </h2>
        <p className="surface-card-sub">
          Customize your virtual team by adding specialized AI engineers with their own prompts and skills.
        </p>

        <form onSubmit={handleHire} className="form-grid">
          <div className="field">
            <label htmlFor="agent-name-input">Agent Name</label>
            <input
              id="agent-name-input"
              className="text-control"
              required
              minLength={2}
              placeholder="e.g. Nadia Rahman"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <span className="field-error">Enter an agent name (at least 2 characters).</span>
          </div>
          <div className="field">
            <label htmlFor="agent-role-input">Role Title</label>
            <input
              id="agent-role-input"
              className="text-control"
              required
              minLength={2}
              placeholder="e.g. Database Engineer"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            />
            <span className="field-error">Enter a role title.</span>
          </div>
          <div className="field">
            <label htmlFor="agent-dept-select">Department</label>
            <select
              id="agent-dept-select"
              className="select-control"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="Leadership">Leadership</option>
              <option value="Architecture">Architecture</option>
              <option value="Engineering">Engineering</option>
              <option value="Quality & Security">Quality & Security</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="agent-accent-select">Badge Accent</label>
            <select
              id="agent-accent-select"
              className="select-control"
              value={accent}
              onChange={(e) => setAccent(e.target.value)}
            >
              <option value="teal">Teal</option>
              <option value="emerald">Emerald</option>
              <option value="sky">Sky Blue</option>
              <option value="amber">Amber</option>
              <option value="rose">Rose</option>
            </select>
          </div>
          <div className="field full">
            <label htmlFor="agent-skills-input">Skills (comma separated)</label>
            <input
              id="agent-skills-input"
              className="text-control"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
            />
          </div>
          <div className="field full">
            <label htmlFor="agent-prompt-input">Role System Instructions</label>
            <textarea
              id="agent-prompt-input"
              className="textarea-control"
              rows={2}
              placeholder="Optional custom system prompt for this engineer..."
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
            />
          </div>
          <div className="field full">
            <button type="submit" className="btn btn-primary">
              <Plus size={15} aria-hidden="true" />
              Add AI Team Member
            </button>
          </div>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
          {agents.map((a) => (
            <div key={a.id} className="kb-item" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div className="avatar" data-accent={a.accent} style={{ width: '34px', height: '34px', fontSize: '0.78rem' }}>
                  {a.initials}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{a.name}</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                    {a.role} · {a.department} · {a.desk}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                aria-label={`Remove ${a.name}`}
                disabled={agents.length <= 1}
                onClick={() => onDeleteAgent(a.id)}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="surface-card" aria-labelledby="kb-heading">
        <h2 id="kb-heading" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <BookOpen size={18} aria-hidden="true" />
          Office Knowledge Base ({knowledgeDocs.length})
        </h2>
        <p className="surface-card-sub">
          Shared engineering SOPs, coding conventions, and architecture guidelines loaded automatically into every task run.
        </p>

        <form onSubmit={handleAddDoc} className="form-grid">
          <div className="field">
            <label htmlFor="kb-title-input">Document Title</label>
            <input
              id="kb-title-input"
              className="text-control"
              required
              minLength={3}
              placeholder="e.g. REST API Error Format"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
            />
            <span className="field-error">Enter a document title (at least 3 characters).</span>
          </div>
          <div className="field">
            <label htmlFor="kb-category-select">Category</label>
            <select
              id="kb-category-select"
              className="select-control"
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value)}
            >
              <option value="Architecture">Architecture</option>
              <option value="Security">Security</option>
              <option value="Frontend">Frontend</option>
              <option value="Backend">Backend</option>
              <option value="QA & DevOps">QA & DevOps</option>
            </select>
          </div>
          <div className="field full">
            <label htmlFor="kb-content-input">SOP / Standard Content</label>
            <textarea
              id="kb-content-input"
              className="textarea-control"
              required
              minLength={10}
              rows={3}
              placeholder="Write conventions or standards every AI agent should follow..."
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
            />
            <span className="field-error">Provide at least 10 characters of guidance.</span>
          </div>
          <div className="field full">
            <button type="submit" className="btn btn-primary">
              <Plus size={15} aria-hidden="true" />
              Save to Knowledge Base
            </button>
          </div>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '6px' }}>
          {knowledgeDocs.map((doc) => (
            <article key={doc.id} className="kb-item">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div>
                  <strong style={{ fontSize: '0.88rem' }}>{doc.title}</strong>
                  <span className="skill-tag" style={{ marginLeft: '8px' }}>
                    {doc.category}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  aria-label={`Delete ${doc.title}`}
                  onClick={() => onDeleteDoc(doc.id)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
              <p style={{ margin: 0, fontSize: '0.81rem', color: 'var(--ink-secondary)' }}>
                {doc.content}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
