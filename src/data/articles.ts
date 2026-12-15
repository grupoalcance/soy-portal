export interface ArticleItem {
    slug: string;
    title: string;
    excerpt: string;
    category: string;
    categorySlug: string;
    city?: string;
    tags: string[];
    author: string;
    date: string;
    readTime: string;
    image: string;
    photoCaption?: string;
    toc?: string[];
    body: string[];
    articleTags?: string[];
}