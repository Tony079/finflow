import React, { type HTMLAttributes, type TableHTMLAttributes, type TdHTMLAttributes, type ThHTMLAttributes } from 'react'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const TableContainer: React.FC<HTMLAttributes<HTMLDivElement>> = ({ className, children, ...props }) => {
  return (
    <div className={twMerge(clsx('w-full overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs', className))} {...props}>
      {children}
    </div>
  )
}

export const Table: React.FC<TableHTMLAttributes<HTMLTableElement>> = ({ className, children, ...props }) => {
  return (
    <table className={twMerge(clsx('w-full text-left text-sm text-slate-700 divide-y divide-slate-200', className))} {...props}>
      {children}
    </table>
  )
}

export const TableHead: React.FC<HTMLAttributes<HTMLTableSectionElement>> = ({ className, children, ...props }) => {
  return (
    <thead className={twMerge(clsx('bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500', className))} {...props}>
      {children}
    </thead>
  )
}

export const TableBody: React.FC<HTMLAttributes<HTMLTableSectionElement>> = ({ className, children, ...props }) => {
  return (
    <tbody className={twMerge(clsx('divide-y divide-slate-100 bg-white', className))} {...props}>
      {children}
    </tbody>
  )
}

export const TableRow: React.FC<HTMLAttributes<HTMLTableRowElement>> = ({ className, children, ...props }) => {
  return (
    <tr className={twMerge(clsx('hover:bg-slate-50/60 transition-colors', className))} {...props}>
      {children}
    </tr>
  )
}

export const TableHeaderCell: React.FC<ThHTMLAttributes<HTMLTableCellElement>> = ({ className, children, ...props }) => {
  return (
    <th className={twMerge(clsx('px-6 py-3.5', className))} {...props}>
      {children}
    </th>
  )
}

export const TableCell: React.FC<TdHTMLAttributes<HTMLTableCellElement>> = ({ className, children, ...props }) => {
  return (
    <td className={twMerge(clsx('px-6 py-4 whitespace-nowrap', className))} {...props}>
      {children}
    </td>
  )
}
