import type { APIRoute } from "astro";
import fs from "node:fs/promises";
import path from "node:path";

export const POST: APIRoute = async ({ request }) => {
    try {
        const formData = await request.formData();
        const files = formData
            .getAll("files")
            .filter((item): item is File => item instanceof File && item.size > 0);

        if (files.length === 0) {
            return new Response(
                JSON.stringify({ ok: false, error: "No se recibieron archivos válidos." }),
                { status: 400, headers: { "Content-Type": "application/json" } },
            );
        }

        const uploadDir = path.resolve(process.cwd(), "public", "img", "notas");
        await fs.mkdir(uploadDir, { recursive: true });

        const savedPaths: string[] = [];

        for (const file of files) {
            const originalName = file.name || "imagen.jpg";
            const ext = path.extname(originalName).toLowerCase() || ".jpg";
            const safeExt = [".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(ext)
                ? ext
                : ".jpg";
            const baseName = path
                .basename(originalName, path.extname(originalName))
                .toLowerCase()
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-+|-+$/g, "") || "nota";

            const uniqueName = `${baseName}-${Date.now()}-${Math.floor(Math.random() * 1000)}${safeExt}`;
            const fullPath = path.join(uploadDir, uniqueName);
            const buffer = Buffer.from(await file.arrayBuffer());

            await fs.writeFile(fullPath, buffer);
            savedPaths.push(`/img/notas/${uniqueName}`);
        }

        return new Response(
            JSON.stringify({ ok: true, paths: savedPaths }),
            { status: 200, headers: { "Content-Type": "application/json" } },
        );
    } catch (err) {
        return new Response(
            JSON.stringify({
                ok: false,
                error: err instanceof Error ? err.message : "Error al guardar la imagen.",
            }),
            { status: 500, headers: { "Content-Type": "application/json" } },
        );
    }
};