import { Link } from 'react-router-dom';
import { creator } from '../lib/creator';

const primaryLinks = [
  { label: 'Portfolio', href: creator.links.portfolio, hint: 'anik-async.vercel.app' },
  { label: 'Personal blog', href: creator.links.blog, hint: 'Experiences & notes' },
  { label: 'Resume', href: creator.resumePath, hint: 'flowcv.com' },
  { label: 'LinkedIn', href: creator.links.linkedin, hint: 'Professional profile' },
  { label: 'X / Twitter', href: creator.links.x, hint: 'Updates' },
] as const;

const moreLinks = [
  { label: 'ORCID', href: creator.links.orcid },
  { label: 'Hugging Face', href: creator.links.huggingface },
  { label: 'Stack Overflow', href: creator.links.stackoverflow },
  { label: 'Credly', href: creator.links.credly },
] as const;

export function CreatorPage() {
  return (
    <article className="page-doc creator">
      <header className="page-hero">
        <p className="eyebrow">Open-source creator</p>
        <h1>{creator.name}</h1>
        <p className="lede accent">{creator.title}</p>
        <p className="muted">{creator.location}</p>
        <p className="body-text">{creator.summary}</p>
      </header>

      <section className="card stack">
        <h2>Engineering philosophy</h2>
        {creator.philosophy.split('\n\n').map((para) => (
          <p key={para.slice(0, 48)} className="body-text">
            {para}
          </p>
        ))}
      </section>

      <section className="stack">
        <h2>GitHub</h2>
        <p className="muted">Projects live across two personal accounts:</p>
        <ul className="link-cards">
          {creator.githubAccounts.map((account) => (
            <li key={account.href}>
              <a href={account.href} target="_blank" rel="noreferrer" className="card link-card">
                <span className="accent">{account.handle}</span>
                <span className="muted small">{account.blurb}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="stack">
        <h2>Links</h2>
        <ul className="link-cards">
          {primaryLinks.map((item) => (
            <li key={item.href}>
              <a href={item.href} target="_blank" rel="noreferrer" className="card link-card">
                <span className="accent">{item.label}</span>
                <span className="muted small">{item.hint}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="stack">
        <h2>How to reach me</h2>
        <div className="chip-row">
          <a href={`mailto:${creator.email}`} className="chip">
            {creator.email}
          </a>
          <a href={`mailto:${creator.emailAlt}`} className="chip">
            {creator.emailAlt}
          </a>
          {moreLinks.map((item) => (
            <a key={item.href} href={item.href} target="_blank" rel="noreferrer" className="chip">
              {item.label}
            </a>
          ))}
        </div>
      </section>

      <section className="stack">
        <h2>Skills</h2>
        <div className="chip-row">
          {creator.skills.map((skill) => (
            <span key={skill} className="chip quiet">
              {skill}
            </span>
          ))}
        </div>
      </section>

      <section className="stack">
        <h2>Open-source tools</h2>
        <p className="muted">Audits, mocks, docs, commits — developer tooling for real stacks.</p>
        <ul className="stack">
          {creator.ossProjects.map((project) => (
            <li key={project.name} className="card stack">
              <h3 className="accent">{project.name}</h3>
              <p className="body-text tight">{project.blurb}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="stack">
        <h2>{creator.devtoolsLab.name}</h2>
        <p className="muted">{creator.devtoolsLab.note}</p>
        <a
          href={creator.devtoolsLab.hub}
          target="_blank"
          rel="noreferrer"
          className="mono tiny accent"
        >
          {creator.devtoolsLab.hub.replace(/^https?:\/\//, '')}
        </a>
        <ul className="link-cards">
          {creator.devtoolsLab.tools.map((tool) => (
            <li key={tool.name} className="card link-card">
              <span className="accent">{tool.name}</span>
              <span className="muted small">{tool.blurb}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card stack">
        <h2>About CommitGenie</h2>
        <p className="body-text">
          Open-source by {creator.name} — a TypeScript CLI and Workspace UI that turns staged git diffs
          into Conventional Commits, with hunk staging, risk checks, message lint, split planner, PR pack,
          prepare-commit-msg hook, VS Code commands, and optional local Ollama (heuristic works offline).
        </p>
        <div className="btn-row">
          <Link to="/docs" className="btn">
            Project docs
          </Link>
        </div>
      </section>
    </article>
  );
}
