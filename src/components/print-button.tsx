'use client';
import { Printer } from 'lucide-react';
import { btn } from './ui/display';
export function PrintButton({ label = 'In / PDF' }: { label?: string }) { return <button type="button" className={btn('soft', 'md', 'no-print')} onClick={() => print()}><Printer size={16} />{label}</button>; }
