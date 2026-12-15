import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

export const collections = {
	work: defineCollection({
		// Load Markdown files in the src/content/work directory.
		loader: glob({ base: './src/content/work', pattern: '**/*.md' }),
		schema: z.object({
			title: z.string(),
			description: z.string(),
			publishDate: z.coerce.date(),
			tags: z.array(z.string()),
			img: z.string(),
			img_alt: z.string().optional(),
			role: z.string(),
			status: z.string(),
			coreFocus: z.string(),
			projectType: z.enum(['flagship', 'anchor', 'highlight']),
			visibility: z.enum(['nda-sanitized', 'public', 'prototype']),
			featured: z.boolean().default(true),
			featuredOrder: z.number().default(99),
		}),
	}),
};
