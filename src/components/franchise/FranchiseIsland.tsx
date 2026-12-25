import FranchiseSection from "./FranchiseSection";
import type { Franchise, Locale } from "../../lib/anime/franchise-normalizer";
import { localizedPath } from "../../i18n";

interface Props {
  franchise: Franchise;
  locale: Locale;
}

export default function FranchiseIsland({ franchise, locale }: Props) {
  const hrefFor = (id: number) => localizedPath(locale, `/anime/${id}`);
  return <FranchiseSection franchise={franchise} hrefFor={hrefFor} locale={locale} />;
}
