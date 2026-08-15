/// <reference types="vite/client" />

interface CSSModule { [key: string]: string }

declare module '*.module.css' {
  const classes: CSSModule;
  export default classes;
}

declare module '*.css' {
  const content: { [key: string]: string };
  export default content;
}
