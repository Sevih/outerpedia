import { NextResponse } from 'next/server';
import { buildTargetTables } from '@/app/[lang]/tools/_contents/damage-calculator/target-tables';
import { isValidLang, LANGS } from '@/lib/i18n/config';

/**
 * GET /api/damage-targets/:lang → les ~5 000 cibles du calculateur de dégâts,
 * localisées (`DcTargetTables`). Le client les demande quand il en a besoin
 * (ouverture du sélecteur, lien partagé) au lieu de les recevoir dans le HTML.
 *
 * Construite au build : données du dépôt, changées au déploiement seulement.
 * Le client ajoute `?v=<version du site>` : un déploiement change l'URL.
 */
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isValidLang(lang)) return NextResponse.json({ error: 'bad_lang' }, { status: 404 });
  return NextResponse.json(await buildTargetTables(lang), {
    headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' },
  });
}
