// Vite's `?raw` imports: a file's text, for tests.
declare module '*?raw' {
  const text: string;
  export default text;
}
