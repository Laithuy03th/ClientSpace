'use client';
import { useState, type ReactNode } from 'react';
import { Dialog } from './ui/overlay';
import { btn } from './ui/display';
export function AutoDialog({ open: o, label, title, children, wide }: { open: boolean; label: string; title: string; children: ReactNode; wide?: boolean }) { const [open, set] = useState(o); return <Dialog open={open} onOpenChange={set} title={title} wide={wide} trigger={<button type="button" className={btn('primary')}>{label}</button>}>{children}</Dialog>; }
