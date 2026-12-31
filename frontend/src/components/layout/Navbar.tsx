import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Menu,
  LogOut,
  Clock,
  Plus,
  Shield,
  User,
} from 'lucide-react'
import { useAuth } from '../../features/auth/context/auth-context'
import { formatUuidShort } from '../../lib/formatters'
import { Button } from '../ui/Button'

export interface NavbarProps {
  onOpenMobileMenu: () => void
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenMobileMenu }) => {
  const { user, expiresAt, logout } = useAuth()
  const navigate = useNavigate()
  const [timeLeft, setTimeLeft] = useState<string>('')

  useEffect(() => {
    if (!expiresAt) return

    const updateCountdown = () => {
      const diffMs = expiresAt - Date.now()
      if (diffMs <= 0) {
        setTimeLeft('Expired')
        return
      }

      const totalSeconds = Math.floor(diffMs / 1000)
      const minutes = Math.floor(totalSeconds / 60)
      const seconds = totalSeconds % 60
      setTimeLeft(`${minutes}:${seconds.toString().padStart(2, '0')}`)
    }

    updateCountdown()
    const interval = setInterval(updateCountdown, 1000)
    return () => clearInterval(interval)
  }, [expiresAt])

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <header className="h-16 bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-20 shadow-xs">
      {/* Left: Mobile Menu & Breadcrumb context */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileMenu}
          className="md:hidden p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 font-medium">
          <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
            <Shield className="w-3.5 h-3.5 text-indigo-600" /> FinFlow Core
          </span>
          <span>/</span>
          <span className="text-slate-500">Microservices Gateway</span>
        </div>
      </div>

      {/* Right: Actions, Token Expiry, User Info, Logout */}
      <div className="flex items-center gap-3">
        {/* Quick New Payment button */}
        <Link to="/payments/new">
          <Button size="sm" variant="primary" leftIcon={<Plus className="w-3.5 h-3.5" />}>
            New Payment
          </Button>
        </Link>

        {/* JWT Session Countdown */}
        {timeLeft && (
          <div
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-600 text-xs font-mono border border-slate-200"
            title="JWT Access Token remaining validity (15m standard lifecycle)"
          >
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>Token: {timeLeft}</span>
          </div>
        )}

        {/* User Identity Chip */}
        <Link
          to="/account"
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-all text-xs"
          title="View account and token security details"
        >
          <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xs shrink-0">
            <User className="w-3.5 h-3.5" />
          </div>
          <div className="hidden sm:flex flex-col text-left">
            <span className="font-semibold text-slate-800 leading-tight">
              {user?.email ? user.email.split('@')[0] : 'Operator'}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {user?.userId ? formatUuidShort(user.userId, 4) : 'User'}
            </span>
          </div>
        </Link>

        {/* Logout */}
        <Button
          size="sm"
          variant="ghost"
          onClick={handleLogout}
          title="Sign out of FinFlow"
          className="text-slate-500 hover:text-rose-600 hover:bg-rose-50"
        >
          <LogOut className="w-4 h-4" />
          <span className="hidden sm:inline ml-1.5">Logout</span>
        </Button>
      </div>
    </header>
  )
}
