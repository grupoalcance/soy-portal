import type { ArticleItem } from "../data/articles";

interface WpTerm {
  id: number;
  name: string;
  slug: string;
  taxonomy: string;
}

const CITY_MAP: Record<string, string> = {
  "la-laguna": "La Laguna",
  torreon: "Torreón",
  durango: "Durango",
  chihuahua: "Chihuahua",
  monterrey: "Monterrey",
  mazatlan: "Mazatlán",
  saltillo: "Saltillo",
  nacional: "Nacional",
  guadalajara: "Guadalajara",
};

const WP_BASE_URL = (
  import.meta.env.PUBLIC_WP_URL || "https://revistasoy.com.mx/cms"
).replace(/\/+$/, "");

const REQUEST_TIMEOUT_MS = 15000;

function stripHtml(html = ""): string {
  return html.replace(/<[^>]*>/g, "").trim();
}

function decodeHtmlEntities(text = ""): string {
  return text
    .replace(/&#8217;/g, "’")
    .replace(/&#8216;/g, "‘")
    .replace(/&#8220;/g, "“")
    .replace(/&#8221;/g, "”")
    .replace(/&#8211;/g, "–")
    .replace(/&#8212;/g, "—")
    .replace(/&#038;|&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function cleanText(html = ""): string {
  return decodeHtmlEntities(stripHtml(html));
}

function htmlToParagraphs(html = ""): string[] {
  const matches = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)];
  if (matches.length > 0) {
    return matches.map((m) => cleanText(m[1])).filter((p) => p.length > 0);
  }
  const plain = cleanText(html);
  return plain ? [plain] : [];
}

function extractGalleryImages(html = "", featuredImage = ""): string[] {
  if (!html) return [];

  const galleryBlocks = [
    ...html.matchAll(
      /<(?:figure|div)[^>]*class="[^"]*(?:wp-block-gallery|gallery|slider|carousel|swiper|metaslider|nivoSlider|soliloquy)[^"]*"[^>]*>([\s\S]*?)<\/(?:figure|div)>/gi,
    ),
  ];

  const sourceHtml =
    galleryBlocks.length > 0
      ? galleryBlocks.map((match) => match[1]).join("\n")
      : html;

  const imgMatches = [
    ...sourceHtml.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi),
  ];
  const urls: string[] = [];

  for (const match of imgMatches) {
    const rawUrl = decodeHtmlEntities(match[1] || "").trim();
    if (!rawUrl || rawUrl.startsWith("data:")) continue;
    if (featuredImage && rawUrl === featuredImage) continue;
    if (!urls.includes(rawUrl)) {
      urls.push(rawUrl);
    }
  }

  return urls;
}

function formatSpanishDate(isoDate = ""): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function estimateReadTime(paragraphs: string[]): string {
  const words = paragraphs.join(" ").trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 200));
  return `${minutes} Min Lectura`;
}

function mapPostToArticle(post: any): ArticleItem {
  const title = cleanText(post?.title?.rendered ?? "Sin título");
  const rawContent = post?.content?.rendered ?? "";
  const body = htmlToParagraphs(rawContent);
  const rawExcerpt = cleanText(post?.excerpt?.rendered ?? "");
  const excerpt = rawExcerpt || body[0] || "";

  const media = post?._embedded?.["wp:featuredmedia"]?.[0];
  const image =
    media?.source_url ||
    "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1400&q=80";

  const galleryImages = extractGalleryImages(rawContent, image);

  const authorName = post?._embedded?.author?.[0]?.name || "SOY";

  const termGroups: WpTerm[][] = post?._embedded?.["wp:term"] ?? [];
  const allTerms = termGroups.flat();

  const categories = allTerms.filter((t) => t.taxonomy === "category");
  const postTags = allTerms.filter((t) => t.taxonomy === "post_tag");

  const cityTerm = categories.find((c) => Boolean(CITY_MAP[c.slug]));
  const city = cityTerm ? CITY_MAP[cityTerm.slug] : undefined;

  const sectionTerm =
    categories.find((c) => !CITY_MAP[c.slug] && c.slug !== "uncategorized") ||
    categories[0];

  const category = sectionTerm ? cleanText(sectionTerm.name) : "Noticias";
  const categorySlug = sectionTerm ? sectionTerm.slug : "nacional";
  const categorySlugs = categories.map((c) => c.slug);

  const tags = Array.from(
    new Set([
      ...categories
        .filter((c) => c.slug !== "uncategorized")
        .map((c) => cleanText(c.name).toUpperCase()),
      ...postTags.map((t) => cleanText(t.name).toUpperCase()),
    ]),
  );

  const articleTags = Array.from(
    new Set([
      ...categories
        .filter((c) => c.slug !== "uncategorized")
        .map((c) => cleanText(c.name)),
      ...postTags.map((t) => cleanText(t.name)),
    ]),
  );

  return {
    slug: post.slug,
    title,
    excerpt,
    category,
    categorySlug,
    categorySlugs,
    city,
    tags,
    author: authorName,
    date: formatSpanishDate(post.date),
    readTime: estimateReadTime(body),
    image,
    galleryImages,
    photoCaption: media?.caption?.rendered
      ? cleanText(media.caption.rendered)
      : undefined,
    body,
    articleTags,
  };
}

async function fetchWithTimeout(url: string): Promise<Response> {
  return fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

export async function getAllArticles(): Promise<ArticleItem[]> {
  const firstUrl = `${WP_BASE_URL}/wp-json/wp/v2/posts?_embed&per_page=100&page=1`;

  try {
    const firstRes = await fetchWithTimeout(firstUrl);

    if (!firstRes.ok) {
      console.warn(
        `No se pudo consultar WordPress (${firstRes.status}): ${firstUrl}`,
      );
      return [];
    }

    const totalPages = Number(firstRes.headers.get("X-WP-TotalPages") || "1");
    const firstPosts = await firstRes.json();
    const allPosts: any[] = Array.isArray(firstPosts) ? [...firstPosts] : [];

    for (let page = 2; page <= totalPages; page++) {
      const pageUrl = `${WP_BASE_URL}/wp-json/wp/v2/posts?_embed&per_page=100&page=${page}`;
      try {
        const res = await fetchWithTimeout(pageUrl);
        if (res.ok) {
          const pagePosts = await res.json();
          if (Array.isArray(pagePosts)) {
            allPosts.push(...pagePosts);
          }
        }
      } catch (pageError) {
        console.warn(
          `Error al consultar página ${page} de WordPress:`,
          pageError,
        );
      }
    }

    return allPosts.map(mapPostToArticle);
  } catch (error) {
    console.warn("Error al conectar con WordPress durante el build:", error);
    return [];
  }
}
