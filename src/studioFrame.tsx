import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { APP_WEB_URL } from './store';
import { STUDIO_HTML } from './studioHtml';

export interface StudioHandle { send(msg: object): void }

/** The studio editor inside the phone app. The page is bundled with the app; only the cut-out tool is downloaded. */
export const StudioFrame = forwardRef<StudioHandle, { onMessage(m: any): void; color: string }>(function StudioFrame({ onMessage, color }, ref) {
  const web = useRef<WebView<object>>(null);
  useImperativeHandle(ref, () => ({
    // JSON is a safe script literal once the two line separators are escaped
    send: (msg) => web.current?.injectJavaScript(`window.kobbi(${JSON.stringify(msg).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')});true;`),
  }));
  return (
    <WebView<object>
      ref={web}
      source={{ html: STUDIO_HTML, baseUrl: `${APP_WEB_URL}/` }}
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={(r) => r.url.startsWith(APP_WEB_URL) || r.url.startsWith('about:') || r.url.startsWith('data:')}
      onMessage={(e) => {
        try {
          onMessage(JSON.parse(e.nativeEvent.data));
        } catch {}
      }}
      bounces={false}
      overScrollMode="never"
      scrollEnabled={false}
      setSupportMultipleWindows={false}
      hideKeyboardAccessoryView
      style={{ flex: 1, backgroundColor: color }}
    />
  );
});
