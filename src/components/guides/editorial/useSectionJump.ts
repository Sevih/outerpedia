'use client';

import { useCallback, useEffect, useRef } from 'react';
import { readHashParam, writeHashParam } from '@/lib/url-hash';

/** Paramètre du hash qui porte la section : `#section=combat`, à côté de `tab=`. */
const HASH_KEY = 'section';

/** Décalage de visée : header sticky du site + une barre de sommaire. */
const SCROLL_OFFSET = 110;

function scrollToSection(id: string, behavior: ScrollBehavior): boolean {
  const el = document.getElementById(id);
  if (!el) return false;
  window.scrollTo({
    top: el.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET,
    behavior,
  });
  return true;
}

/**
 * Saut vers une section de la page, partageable. Le clic écrit `#section=<id>` ;
 * l'arrivée par ce lien y défile. Un paramètre nommé, pas `#<id>` : le hash porte
 * déjà l'onglet du guide (`tab=`).
 *
 * `ids` : les sections proposées. Un onglet resélectionné par le hash n'affiche
 * son contenu qu'après l'hydratation, dans la même instance : le défilement
 * d'arrivée se retente donc quand la liste change, et n'a lieu qu'une fois.
 */
export function useSectionJump(ids: string[]): (id: string) => void {
  const arrived = useRef(false);
  const key = ids.join(' ');

  useEffect(() => {
    if (arrived.current) return;
    const id = readHashParam(HASH_KEY);
    if (id && key.split(' ').includes(id)) arrived.current = scrollToSection(id, 'auto');
  }, [key]);

  // Onglet quitté : ses sections ne sont plus dans la page, le hash n'en garde
  // pas la trace (sinon le retour sur l'onglet redéfilerait tout seul). Le test
  // sur le DOM épargne le double montage du mode strict.
  useEffect(
    () => () => {
      const id = readHashParam(HASH_KEY);
      if (id && key.split(' ').includes(id) && !document.getElementById(id)) {
        writeHashParam(HASH_KEY, null);
      }
    },
    [key],
  );

  return useCallback((id: string) => {
    arrived.current = true;
    if (scrollToSection(id, 'smooth')) writeHashParam(HASH_KEY, id);
  }, []);
}
