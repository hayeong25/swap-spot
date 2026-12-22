'use client';

import Script from 'next/script';
import 'swagger-ui-dist/swagger-ui.css';

type SwaggerInitializer = (options: {
  url: string; dom_id: string; validatorUrl: null;
}) => unknown;

export default function ApiDocs() {
  return <>
    <div id="swagger-ui" />
    <Script src="/docs/assets/swagger-ui-bundle.js" onReady={() => {
      const swagger = (window as Window & { SwaggerUIBundle?: SwaggerInitializer }).SwaggerUIBundle;
      swagger?.({ url: '/openapi.json', dom_id: '#swagger-ui', validatorUrl: null });
    }} />
  </>;
}
