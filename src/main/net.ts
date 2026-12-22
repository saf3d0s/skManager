import { ProxyAgent, Socks5ProxyAgent } from 'undici';
import { getSettings } from './db';

const SUPPORTED_PROTOCOLS = new Set(['http:', 'https:', 'socks5:', 'socks:']);

export function validateProxyUrl(raw: string): string | null {
  const url = raw.trim();
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return '代理地址格式无效，请填写 http://、https:// 或 socks5:// 开头的地址';
  }
  if (!SUPPORTED_PROTOCOLS.has(parsed.protocol)) {
    return '代理地址仅支持 http://、https:// 或 socks5:// 协议';
  }
  if (!parsed.hostname) return '代理地址缺少主机名';
  return null;
}

function buildProxyDispatcher() {
  const { proxy } = getSettings();
  if (!proxy.enabled) return null;
  const url = proxy.url.trim();
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    return new ProxyAgent(url);
  }
  if (parsed.protocol === 'socks5:' || parsed.protocol === 'socks:') {
    return new Socks5ProxyAgent(url);
  }
  return null;
}

export async function fetchWithProxy(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const dispatcher = buildProxyDispatcher();
  if (!dispatcher) return fetch(input, init);
  const options: RequestInit & { dispatcher?: unknown } = { ...init, dispatcher };
  return fetch(input, options);
}
