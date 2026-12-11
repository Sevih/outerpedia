/**
 * Bandeau « guides en cours de rédaction » d'une vue de catégorie qui montre ses
 * guides `hidden` en cartes grises (hub Chaos Rift, onglet Very Hard
 * d'Adventure ; sevih, 11/12 14:18 : « le meme disclaimer en haut de page »).
 */
export function PendingBanner({ text }: { text: string }) {
  return (
    <p role="note" className="panel-warning text-content px-4 py-3 text-center text-sm">
      {text}
    </p>
  );
}
