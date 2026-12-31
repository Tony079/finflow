import React, { type HTMLAttributes } from 'react'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const Card: React.FC<HTMLAttributes<HTMLDivElement>> = ({ className, children, ...props }) => {
  return (
    <div
      className={twMerge(
        clsx(
          'bg-white rounded-xl border border-slate-200/80 shadow-xs hover:border-slate-300/80 transition-all duration-150',
          className
        )
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export const CardHeader: React.FC<HTMLAttributes<HTMLDivElement>> = ({ className, children, ...props }) => {
  return (
    <div className={twMerge(clsx('px-6 py-5 border-b border-slate-100', className))} {...props}>
      {children}
    </div>
  )
}

export const CardTitle: React.FC<HTMLAttributes<HTMLHeadingElement>> = ({ className, children, ...props }) => {
  return (
    <h3 className={twMerge(clsx('text-base font-semibold text-slate-900 tracking-tight', className))} {...props}>
      {children}
    </h3>
  )
}

export const CardDescription: React.FC<HTMLAttributes<HTMLParagraphElement>> = ({
  className,
  children,
  ...props
}) => {
  return (
    <p className={twMerge(clsx('text-xs text-slate-500 mt-1', className))} {...props}>
      {children}
    </p>
  )
}

export const CardContent: React.FC<HTMLAttributes<HTMLDivElement>> = ({ className, children, ...props }) => {
  return (
    <div className={twMerge(clsx('px-6 py-5', className))} {...props}>
      {children}
    </div>
  )
}

export const CardFooter: React.FC<HTMLAttributes<HTMLDivElement>> = ({ className, children, ...props }) => {
  return (
    <div
      className={twMerge(clsx('px-6 py-4 border-t border-slate-100 bg-slate-50/50 rounded-b-xl flex items-center', className))}
      {...props}
    >
      {children}
    </div>
  )
}
