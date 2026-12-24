import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { STUDIO_HTML } from './studioHtml';

export interface StudioHandle { send(msg: object): void }

/** The same studio editor on the web, in a same-origin frame. */
export const StudioFrame = forwardRef<StudioHandle, { onMessage(m: any): void; color: string }>(function StudioFrame({ onMessage, color }, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  const cb = useRef(onMessage);
  useEffect(() => {
    cb.current = onMessage;
  });
  useImperativeHandle(ref, () => ({ send: (msg) => frame.current?.contentWindow?.postMessage({ kobbiApp: msg }, window.location.origin) }));
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data?.kobbiStudio) return;
      cb.current(JSON.parse(e.data.kobbiStudio));
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  return <iframe ref={frame} title="Baby Studio editor" srcDoc={STUDIO_HTML} style={{ flex: 1, border: 0, width: '100%', height: '100%', backgroundColor: color }} />;
});
