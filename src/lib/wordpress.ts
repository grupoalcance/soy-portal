import type { ArticleItem } from "../data/articles";

interface WpTerm {
    id: number;
    name: string;
    slug: string;
    taxonomy: string;
}

const CITY_MAP: Record<string, string> = {
    "la-laguna": "La Laguna",
    durango: "Durango",
    nacional: "Nacional",
    torreon: "Torreón",
    guadalajara: "Guadalajara",
    monterrey: "Monterrey",
};

const WP_BASE_URL = (
    import.meta.env.PUBLIC_WP_URL ||
    "https://swift-lavenderblush-wildcat-63.hostingersite.com/cms"
).replace(/\/+$/, "");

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
    const body = htmlToParagraphs(post?.content?.rendered ?? "");
    const rawExcerpt = cleanText(post?.excerpt?.rendered ?? "");
    const excerpt = rawExcerpt || body[0] || "";

    const media = post?._embedded?.["wp:featuredmedia"]?.[0];
    const image =
        media?.source_url ||
        "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1400&q=80";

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

    const tags = Array.from(
        new Set([
            ...categories
                .filter((c) => c.slug !== "uncategorized")
                .map((c) => cleanText(c.name).toUpperCase()),
            ...postTags.map((t) => cleanText(t.name).toUpperCase()),
        ])
    );

    const articleTags = Array.from(
        new Set([
            ...categories
                .filter((c) => c.slug !== "uncategorized")
                .map((c) => cleanText(c.name)),
            ...postTags.map((t) => cleanText(t.name)),
        ])
    );

    return {
        slug: post.slug,
        title,
        excerpt,
        category,
        categorySlug,
        city,
        tags,
        author: authorName,
        date: formatSpanishDate(post.date),
        readTime: estimateReadTime(body),
        image,
        photoCaption: media?.caption?.rendered
            ? cleanText(media.caption.rendered)
            : undefined,
        body,
        articleTags,
    };
}

export async function getAllArticles(): Promise<ArticleItem[]> {
    const firstUrl = `${WP_BASE_URL}/wp-json/wp/v2/posts?_embed&per_page=100&page=1`;
    const firstRes = await fetch(firstUrl);

    if (!firstRes.ok) {
        throw new Error(`Error al consultar WordPress (${firstRes.status}): ${firstUrl}`);
    }

    const totalPages = Number(firstRes.headers.get("X-WP-TotalPages") || "1");
    const firstPosts = await firstRes.json();
    const allPosts: any[] = [...firstPosts];

    for (let page = 2; page <= totalPages; page++) {
        const pageUrl = `${WP_BASE_URL}/wp-json/wp/v2/posts?_embed&per_page=100&page=${page}`;
        const res = await fetch(pageUrl);
        if (res.ok) {
            const pagePosts = await res.json();
            allPosts.push(...pagePosts);
        }
    }

    return allPosts.map(mapPostToArticle);
}