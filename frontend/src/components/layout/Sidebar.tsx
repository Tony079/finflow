import React from 'react'
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  CreditCard,
  PlusCircle,
  Layers,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Server,
} from 'lucide-react'
import { clsx } from 'clsx'

export interface SidebarProps {
  isCollapsed: boolean
  onToggle: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
}

interface NavItem {
  name: string
  to: string
  icon: React.ComponentType<{ className?: string }>
  exact?: boolean
}

const navItems: NavItem[] = [
  { name: 'Dashboard', to: '/', icon: LayoutDashboard, exact: true },
  { name: 'Payments', to: '/payments', icon: CreditCard, exact: true },
  { name: 'Create Payment', to: '/payments/new', icon: PlusCircle },
  { name: 'Architecture & Engine', to: '/architecture', icon: Layers },
  { name: 'Account & Session', to: '/account', icon: ShieldCheck },
]

export const Sidebar: React.FC<SidebarProps> = ({
  isCollapsed,
  onToggle,
  mobileOpen,
  onCloseMobile,
}) => {
  const content = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-300 border-r border-slate-800">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-slate-800">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center shrink-0 shadow-md">
            <span className="font-bold text-white tracking-wider text-base">FF</span>
          </div>
          {!isCollapsed && (
            <div className="flex flex-col">
              <span className="font-bold text-white text-base tracking-tight leading-tight">FinFlow</span>
              <span className="text-[10px] text-indigo-400 font-mono uppercase tracking-widest">Enterprise</span>
            </div>
          )}
        </div>
        <button
          onClick={onToggle}
          className="hidden md:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        <div className={clsx('px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2', isCollapsed && 'sr-only')}>
          Main Menu
        </div>
        {navItems.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150',
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/80',
                  isCollapsed && 'justify-center px-2'
                )
              }
              title={isCollapsed ? item.name : undefined}
            >
              <Icon className={clsx('w-5 h-5 shrink-0')} />
              {!isCollapsed && <span>{item.name}</span>}
            </NavLink>
          )
        })}
      </nav>

      {/* Gateway Status Badge */}
      <div className={clsx('p-3 m-3 rounded-xl bg-slate-800/70 border border-slate-700/60', isCollapsed && 'p-2')}>
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400">
            <Server className="w-4 h-4 shrink-0" />
          </div>
          {!isCollapsed && (
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-semibold text-slate-200 truncate">API Gateway</span>
              <span className="text-[10px] text-emerald-400 font-mono">:8080 Active</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={clsx(
          'hidden md:block shrink-0 transition-all duration-200 ease-in-out h-screen sticky top-0 z-30',
          isCollapsed ? 'w-20' : 'w-64'
        )}
      >
        {content}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">{content}</div>
        </div>
      )}
    </>
  )
}
