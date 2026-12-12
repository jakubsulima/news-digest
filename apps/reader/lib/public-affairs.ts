export function publicAffairs(input: string) {
  const text = input.normalize("NFC").toLowerCase();
  const poland =
    /\b(?:polsk|polac|polsce|poland|polish|senat (?:rp|przyjął|odrzucił|przegłosował)|sejm|warszaw|warsaw|kancelaria premiera|konfederacj|rada ministrów)/u.test(
      text,
    );
  const eu =
    /\b(?:ue\b|eu\b|unii europej|unia europej|european (?:union|parliament|commission|council)|komisj[\p{L}]* europej|parlament\w* europej|tsue\b|cjeu\b|bruksel|brussels|europos)/u.test(
      text,
    ) ||
    (/\bpe\b/.test(text) && /głosow|posł|rezoluc|parlament/.test(text));
  const proposal = /propon|propos|draft|projekt|wniosek/.test(text);
  const action =
    /przegłos|głosow|przyją|przyję|podpis|zawet|uchwal|przyjm|odrzuc|wchodzi w życie|wejdzie w życie|powoła|dymisj|\b(?:passed|signed|approved|adopted|reject|appoint|vote|veto|enters into force)/.test(
      text,
    );
  const politics =
    /\b(?:sejm|senat|rząd|weto|ustaw|wybor|premier|minister|prezydent|parlament|polity|posł|president|election|politic|government|bill\b|parliament|commission|council|komisj|tsue|rada ue)/.test(
      text,
    ) ||
    (eu && (action || proposal));
  const kind = /sondaż|opinion poll/.test(text)
    ? "poll"
    : /komentarz|opinion:|commentary/.test(text)
      ? "comment"
      : null;
  return { poland, eu, politics, proposal, kind, decision: politics && (action || proposal) && !kind };
}

export function affairsBonus(text: string) {
  const tags = publicAffairs(text);
  return tags.decision && (tags.poland || tags.eu) ? 3 : 0;
}
