/** Su Cloudflare `fetch` fallisce se chiamata come metodo di un altro oggetto, ad esempio `this`. */
export const globalFetch: typeof fetch = (input, init) => fetch(input, init);
