import type { Request } from 'express';

export interface RouteSeoMeta {
  title: string;
  description: string;
  canonicalPath: string;
  robots: 'index, follow' | 'noindex, nofollow';
  ogType: 'website';
  includeLandingHtml: boolean;
  prerenderKind: 'landing' | 'pricing' | 'terms' | 'privacy' | 'spa';
}

export const DEFAULT_PUBLIC_BASE_URL = 'https://viatexto.com';
export const OG_IMAGE_PATH = '/og-image.jpg';
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_IMAGE_ALT =
  'Mesa editorial de roteirista iluminada com pasta de linho aberta contendo páginas de roteiro no Via_texto';

const LANDING_TITLE = 'Via_texto — Estúdio Colaborativo de Roteiros';
const LANDING_DESCRIPTION =
  'Escreva roteiros no padrão profissional com edição colaborativa em tempo real, modo offline-first, mentoria dramatúrgica por IA e integração ao Google Drive.';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeBaseUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.protocol}//${parsed.host}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function resolvePublicBaseUrl(req?: Pick<Request, 'headers' | 'protocol'>): string {
  const envAppUrl = normalizeBaseUrl(process.env.APP_URL || '');
  if (envAppUrl) return envAppUrl;

  const envDomain = (process.env.PUBLIC_APP_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (envDomain && !envDomain.includes('localhost') && !envDomain.includes('127.0.0.1')) {
    return `https://${envDomain}`;
  }

  if (req?.headers) {
    const rawHost = req.headers['x-forwarded-host'] ?? req.headers.host;
    const host = (Array.isArray(rawHost) ? rawHost[0] : rawHost || '').split(',')[0].trim();
    if (host && !/localhost|127\.0\.0\.1|0\.0\.0\.0/.test(host)) {
      const rawProto = req.headers['x-forwarded-proto'];
      const proto = ((Array.isArray(rawProto) ? rawProto[0] : rawProto) || req.protocol || 'https')
        .split(',')[0]
        .trim();
      const safeProto = proto === 'http' ? 'http' : 'https';
      const candidate = normalizeBaseUrl(`${safeProto}://${host}`);
      if (candidate) return candidate;
    }
  }

  return DEFAULT_PUBLIC_BASE_URL;
}

export function resolveRouteSeoMeta(pathname: string, hasEditorQuery: boolean): RouteSeoMeta {
  const cleanPath = (pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';

  if (hasEditorQuery) {
    return {
      title: LANDING_TITLE,
      description: LANDING_DESCRIPTION,
      canonicalPath: '/',
      robots: 'noindex, nofollow',
      ogType: 'website',
      includeLandingHtml: false,
      prerenderKind: 'spa',
    };
  }

  switch (cleanPath) {
    case '/planos':
    case '/pricing':
      return {
        title: 'Planos e Assinaturas — Via_texto',
        description:
          'Conheça os planos do Via_texto para roteiristas independentes, salas de roteiro e produtoras com colaboração em tempo real e mentoria por IA.',
        canonicalPath: '/planos',
        robots: 'index, follow',
        ogType: 'website',
        includeLandingHtml: false,
        prerenderKind: 'pricing',
      };
    case '/termos':
    case '/terms':
      return {
        title: 'Termos de Uso — Via_texto',
        description:
          'Consulte os Termos de Uso do Via_texto, incluindo propriedade intelectual dos roteiros, colaboração, integrações e uso responsável da plataforma.',
        canonicalPath: '/termos',
        robots: 'index, follow',
        ogType: 'website',
        includeLandingHtml: false,
        prerenderKind: 'terms',
      };
    case '/privacidade':
    case '/privacy':
      return {
        title: 'Política de Privacidade (LGPD) — Via_texto',
        description:
          'Saiba como o Via_texto protege seus dados pessoais e roteiros em conformidade com a LGPD, com controle sobre conta e pastas do Google Drive.',
        canonicalPath: '/privacidade',
        robots: 'index, follow',
        ogType: 'website',
        includeLandingHtml: false,
        prerenderKind: 'privacy',
      };
    case '/admin':
      return {
        title: 'Painel Admin — Via_texto',
        description: 'Área administrativa protegida da plataforma Via_texto.',
        canonicalPath: '/admin',
        robots: 'noindex, nofollow',
        ogType: 'website',
        includeLandingHtml: false,
        prerenderKind: 'spa',
      };
    case '/apresentacao':
    case '/presentation':
      return {
        title: 'Apresentação — Via_texto',
        description: 'Apresentação institucional da plataforma Via_texto.',
        canonicalPath: '/apresentacao',
        robots: 'noindex, nofollow',
        ogType: 'website',
        includeLandingHtml: false,
        prerenderKind: 'spa',
      };
    default:
      return {
        title: LANDING_TITLE,
        description: LANDING_DESCRIPTION,
        canonicalPath: '/',
        robots: 'index, follow',
        ogType: 'website',
        includeLandingHtml: true,
        prerenderKind: 'landing',
      };
  }
}

export function buildPrerenderedLandingHtml(baseUrl: string): string {
  const safeBase = escapeHtml(baseUrl);
  const ogImg = escapeHtml(`${baseUrl}${OG_IMAGE_PATH}`);

  return `<div style="min-height:100vh;display:flex;flex-direction:column;background:#F5F2EB;color:#141413;font-family:'Manrope',system-ui,-apple-system,sans-serif;">
  <header style="display:flex;align-items:center;justify-content:space-between;gap:24px;padding:18px 24px;border-bottom:1px solid #DFD9CC;">
    <a href="${safeBase}/" style="font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;font-weight:700;color:#141413;text-decoration:none;letter-spacing:-0.01em;">Via_texto</a>
    <nav aria-label="Navegação principal" style="display:flex;align-items:center;gap:24px;font-size:14px;font-weight:500;">
      <a href="${safeBase}/#inicio" style="color:#54514A;text-decoration:none;">Estúdio</a>
      <a href="${safeBase}/#arquitetura" style="color:#54514A;text-decoration:none;">Fluxo Editorial</a>
      <a href="${safeBase}/planos" style="color:#54514A;text-decoration:none;">Planos</a>
    </nav>
  </header>
  <main id="inicio" style="flex:1;max-width:72rem;width:100%;margin:0 auto;padding:48px 24px 72px;box-sizing:border-box;">
    <section>
      <p style="font-size:12px;font-weight:600;color:#9A6B2F;margin:0 0 16px;">Estúdio Colaborativo de Roteiros</p>
      <h1 style="font-family:'Cormorant Garamond',Georgia,serif;font-size:clamp(36px,5vw,56px);font-weight:600;line-height:1.06;margin:0 0 20px;max-width:18ch;">Onde salas de roteiro escrevem, estruturam e dirigem cada cena.</h1>
      <p style="font-size:16px;line-height:1.65;color:#54514A;max-width:40rem;margin:0 0 28px;">Formatação cinematográfica automática, painéis modulares dimensionáveis, pastas conectadas ao Google Drive e mentoria dramatúrgica em texto no mesmo espaço de trabalho.</p>
      <img src="${ogImg}" alt="${escapeHtml(OG_IMAGE_ALT)}" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" style="display:block;width:100%;max-width:760px;height:auto;border-radius:8px;border:1px solid #DFD9CC;" />
    </section>
    <section id="arquitetura" style="margin-top:56px;padding-top:40px;border-top:1px solid #DFD9CC;">
      <p style="font-size:12px;font-weight:600;color:#9A6B2F;margin:0 0 12px;">Da premissa ao roteiro de produção</p>
      <h2 style="font-family:'Cormorant Garamond',Georgia,serif;font-size:clamp(28px,3.5vw,40px);font-weight:600;line-height:1.12;margin:0 0 24px;">Organização tátil de sala de roteiro com precisão tipográfica.</h2>
      <ul style="list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:24px;">
        <li style="padding-top:16px;border-top:1px solid #ECE8DE;">
          <h3 style="font-size:14px;font-weight:600;margin:0 0 6px;">01. Sumário e Escaleta</h3>
          <p style="font-size:14px;line-height:1.6;color:#54514A;margin:0;">Navegue por cenas, atos ou locações, acompanhe duração estimada e alterne entre roteiro, cartões e breakdown narrativo.</p>
        </li>
        <li style="padding-top:16px;border-top:1px solid #ECE8DE;">
          <h3 style="font-size:14px;font-weight:600;margin:0 0 6px;">02. Pastas do Google Drive</h3>
          <p style="font-size:14px;line-height:1.6;color:#54514A;margin:0;">Conecte pastas pessoais ou compartilhadas com PDFs, DOCX e Google Docs para sustentar sua Base de Conhecimento.</p>
        </li>
        <li style="padding-top:16px;border-top:1px solid #ECE8DE;">
          <h3 style="font-size:14px;font-weight:600;margin:0 0 6px;">03. Mentoria Dramatúrgica</h3>
          <p style="font-size:14px;line-height:1.6;color:#54514A;margin:0;">Analise conflito, ritmo e subtexto da cena ativa por texto sem interromper a concentração na escrita.</p>
        </li>
        <li style="padding-top:16px;border-top:1px solid #ECE8DE;">
          <h3 style="font-size:14px;font-weight:600;margin:0 0 6px;">04. Exportação Profissional</h3>
          <p style="font-size:14px;line-height:1.6;color:#54514A;margin:0;">Importe e exporte no formato .FDX (compatível com Final Draft), Fountain, PDF cinematográfico e .DOCX.</p>
        </li>
      </ul>
    </section>
  </main>
  <footer style="border-top:1px solid #DFD9CC;padding:24px;font-size:12px;color:#78746A;">
    <div style="max-width:72rem;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;">
      <span>Via_texto · Estúdio Colaborativo de Roteiros</span>
      <span>
        <a href="${safeBase}/planos" style="color:#54514A;text-decoration:none;margin-right:16px;">Planos</a>
        <a href="${safeBase}/termos" style="color:#54514A;text-decoration:none;margin-right:16px;">Termos de Uso</a>
        <a href="${safeBase}/privacidade" style="color:#54514A;text-decoration:none;">Política de Privacidade (LGPD)</a>
      </span>
    </div>
  </footer>
</div>`;
}

function buildPrerenderedSubpageHtml(
  kind: 'pricing' | 'terms' | 'privacy',
  meta: RouteSeoMeta,
  baseUrl: string
): string {
  const safeBase = escapeHtml(baseUrl);
  const heading =
    kind === 'pricing'
      ? 'Planos e Assinaturas — Via_texto'
      : kind === 'terms'
        ? 'Termos de Uso — Via_texto'
        : 'Política de Privacidade (LGPD) — Via_texto';

  return `<main style="min-height:100vh;background:#F5F2EB;color:#141413;font-family:'Manrope',system-ui,-apple-system,sans-serif;padding:48px 24px;box-sizing:border-box;">
  <article style="max-width:48rem;margin:0 auto;">
    <a href="${safeBase}/" style="font-family:'Cormorant Garamond',Georgia,serif;font-size:26px;font-weight:700;color:#141413;text-decoration:none;">Via_texto</a>
    <h1 style="font-family:'Cormorant Garamond',Georgia,serif;font-size:38px;font-weight:600;line-height:1.12;margin:24px 0 12px;">${escapeHtml(heading)}</h1>
    <p style="font-size:16px;line-height:1.65;color:#54514A;margin:0 0 24px;">${escapeHtml(meta.description)}</p>
    <p style="font-size:13px;color:#78746A;">Carregando conteúdo interativo do estúdio Via_texto...</p>
  </article>
</main>`;
}

function buildJsonLd(meta: RouteSeoMeta, baseUrl: string): string {
  const payload = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Via_texto',
    url: `${baseUrl}/`,
    image: `${baseUrl}${OG_IMAGE_PATH}`,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'All',
    inLanguage: 'pt-BR',
    description: meta.description,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'BRL',
    },
  };
  return JSON.stringify(payload).replace(/</g, '\\u003c');
}

function buildSeoHeadBlock(meta: RouteSeoMeta, baseUrl: string): string {
  const canonicalUrl = `${baseUrl}${meta.canonicalPath}`;
  const ogImageUrl = `${baseUrl}${OG_IMAGE_PATH}`;
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeCanonical = escapeHtml(canonicalUrl);
  const safeOgImage = escapeHtml(ogImageUrl);
  const safeOgAlt = escapeHtml(OG_IMAGE_ALT);

  return `<!--viatexto:seo-start-->
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    <meta name="robots" content="${meta.robots}" />
    <meta name="theme-color" content="#F5F2EB" />
    <link rel="canonical" href="${safeCanonical}" />
    <meta property="og:site_name" content="Via_texto" />
    <meta property="og:locale" content="pt_BR" />
    <meta property="og:type" content="${meta.ogType}" />
    <meta property="og:url" content="${safeCanonical}" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDesc}" />
    <meta property="og:image" content="${safeOgImage}" />
    <meta property="og:image:secure_url" content="${safeOgImage}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="${OG_IMAGE_WIDTH}" />
    <meta property="og:image:height" content="${OG_IMAGE_HEIGHT}" />
    <meta property="og:image:alt" content="${safeOgAlt}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${safeCanonical}" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <meta name="twitter:image" content="${safeOgImage}" />
    <meta name="twitter:image:alt" content="${safeOgAlt}" />
    <script type="application/ld+json">${buildJsonLd(meta, baseUrl)}</script>
    <!--viatexto:seo-end-->`;
}

export function renderSeoHtml(
  templateHtml: string,
  pathname: string,
  hasEditorQuery: boolean,
  baseUrl: string
): string {
  const meta = resolveRouteSeoMeta(pathname, hasEditorQuery);
  const headBlock = buildSeoHeadBlock(meta, baseUrl);

  let html = templateHtml;
  const seoMarkerRegex = /<!--viatexto:seo-start-->[\s\S]*?<!--viatexto:seo-end-->/;
  if (seoMarkerRegex.test(html)) {
    html = html.replace(seoMarkerRegex, headBlock);
  }

  let bodyMarkup = '';
  if (meta.prerenderKind === 'landing') {
    bodyMarkup = buildPrerenderedLandingHtml(baseUrl);
  } else if (
    meta.prerenderKind === 'pricing' ||
    meta.prerenderKind === 'terms' ||
    meta.prerenderKind === 'privacy'
  ) {
    bodyMarkup = buildPrerenderedSubpageHtml(meta.prerenderKind, meta, baseUrl);
  }

  const ssrMarkerRegex = /<!--viatexto:ssr-start-->[\s\S]*?<!--viatexto:ssr-end-->/;
  if (ssrMarkerRegex.test(html)) {
    html = html.replace(
      ssrMarkerRegex,
      `<!--viatexto:ssr-start-->${bodyMarkup}<!--viatexto:ssr-end-->`
    );
  }

  return html;
}

export function buildRobotsTxt(baseUrl: string): string {
  return `User-agent: *
Allow: /
Disallow: /api/
Disallow: /admin
Disallow: /apresentacao

Sitemap: ${baseUrl}/sitemap.xml
`;
}

export function buildSitemapXml(baseUrl: string): string {
  const safeBase = escapeHtml(baseUrl);
  const routes = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/planos', changefreq: 'weekly', priority: '0.9' },
    { path: '/termos', changefreq: 'monthly', priority: '0.5' },
    { path: '/privacidade', changefreq: 'monthly', priority: '0.5' },
  ];

  const entries = routes
    .map(
      (r) => `  <url>
    <loc>${safeBase}${r.path}</loc>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}
