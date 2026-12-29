import { Link } from 'react-router-dom'
import Layout from '../components/Layout'
import Meta from '../components/Meta'

const projects = [
  {
    name: 'Auto Clicker Pro — Tap, Hold & Swipe',
    description: 'Android automation app that plays back tap, long-press, and swipe sequences on top of any app via the Accessibility Service API. Floating overlay, anti-detection jitter, saved configs, and a $1.49 IAP to remove ads.',
    href: 'https://play.google.com/apps/internaltest/4701674086000963459',
    tags: ['Kotlin', 'Android', 'Jetpack Compose'],
  },
  {
    name: 'Crystal Pokédex',
    description: 'GSC viability reference for Pokémon Crystal — all 251 Pokémon with stats, competitive tiers, and full evolution chains.',
    to: '/pokedex',
    tags: ['React', 'Data', 'Pokémon'],
  },
  {
    name: 'GSC Team Builder',
    description: 'Build and analyze your Gen 2 team — offensive STAB coverage, defensive weakness heatmap, and composition insights.',
    to: '/team-builder',
    tags: ['React', 'Tool', 'Pokémon'],
  },
  {
    name: 'WoW Profession Trackers',
    description: 'Full Midnight Jewelcrafting recipe database for Stormrage-US — skill requirements, unlock methods, exact materials, live Auction House cost-vs-profit math. Built to grow into more professions and expansions.',
    to: '/wow',
    tags: ['React', 'Tool', 'WoW'],
  },
  {
    name: 'Zomboid Crafting',
    description: 'Every craftable and buildable thing in Project Zomboid Build 42, sorted by the skill level that unlocks it. Click one for its full crafting tree: ingredients, substitutes, tools, and how to learn the recipe.',
    to: '/zomboid',
    tags: ['React', 'Tool', 'Project Zomboid'],
  },
]

export default function Projects() {
  return (
    <Layout>
      <Meta title="Projects" description="Things I've built." />

      <div className="mb-10">
        <p className="text-hp-accent text-xs font-semibold uppercase tracking-widest mb-2">
          Work
        </p>
        <h1 className="text-4xl font-bold text-hp-text">Projects</h1>
      </div>

      <ul className="grid sm:grid-cols-2 gap-4">
        {projects.map(project => {
          const inner = (
            <>
              <p className="text-sm font-semibold text-hp-text group-hover:text-hp-accent transition-colors">
                {project.name} →
              </p>
              <p className="text-xs text-hp-muted mt-2 leading-relaxed">
                {project.description}
              </p>
              <div className="flex flex-wrap gap-1.5 mt-4">
                {project.tags.map(tag => (
                  <span key={tag} className="text-xs border border-hp-border text-hp-muted px-2 py-0.5 rounded">
                    {tag}
                  </span>
                ))}
              </div>
            </>
          )

          const cardCls = 'block bg-hp-surface border border-hp-border rounded-lg p-5 hover:border-hp-accent/50 hover:bg-hp-elevated transition-colors group'

          return (
            <li key={project.name}>
              {project.to
                ? <Link to={project.to} className={cardCls}>{inner}</Link>
                : <a href={project.href} target="_blank" rel="noreferrer" className={cardCls}>{inner}</a>
              }
            </li>
          )
        })}
      </ul>
    </Layout>
  )
}
