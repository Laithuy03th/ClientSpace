import { ImageResponse } from 'next/og';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'ClientSpace';
export default function OG() { return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 90, backgroundImage: 'linear-gradient(140deg, #0f5136, #06231a)', color: '#effbf1' }}><div style={{ width: 92, height: 92, background: '#8bd13a', borderRadius: '50% 50% 50% 12px', marginBottom: 46 }} /><div style={{ fontSize: 104, fontWeight: 700, letterSpacing: -4, lineHeight: 1 }}>ClientSpace</div><div style={{ fontSize: 44, marginTop: 28, color: '#cfeed6' }}>Feedback on the exact spot. Approval on the exact version.</div></div>, size); }
