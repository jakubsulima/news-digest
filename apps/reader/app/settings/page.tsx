import { RecentPage } from "@/components/recent-pages";
import { Suspense } from "react";
import { ChevronDown, LogOut, Plus, Rss, Save } from "lucide-react";
import Link from "next/link";

import { AppNavbar } from "@/components/app-navbar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTargetSliders } from "@/components/feed-target-sliders";
import { Input } from "@/components/ui/input";
import { KeywordGroupManager } from "@/components/keyword-group-manager";
import { LanguageToggle } from "@/components/language-toggle";
import { Label } from "@/components/ui/label";
import { EditionNotifications } from "@/components/edition-notifications";
import { pushConfig } from "@/lib/edition-push";
import { PageHeader } from "@/components/page-header";
import { SourceEditorShell } from "@/components/source-editor-shell";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  applyPortfolioSuggestion,
  confirmSourceDiscovery,
  dismissPortfolioSuggestion,
  resetPersonalization,
  saveReaderConfiguration,
  saveReaderDigestSettings,
  saveReaderSource,
  saveReaderSourcePreset,
  saveReaderSources,
  startSourceDiscovery,
} from "@/lib/actions";
import { hasNvidiaSummaryConfig } from "@/lib/ai-summary";
import { requireCurrentReader } from "@/lib/auth";
import {
  renderSettings,
  type ReaderDigestSettings,
} from "@/lib/digest-settings";
import { READER_FEEDS, normalizeReaderFeedId, readerFeedForCategory, type ReaderFeedId } from "@/lib/feed-categories";
import { getReaderFeedInsights } from "@/lib/feed-events";
import { getFeedbackProfileForUser, summarizeFeedbackProfile } from "@/lib/reader-feedback";
import { getRecommendationPolicyGate } from "@/lib/recommendation-policy-server";
import { getReaderSources, SOURCE_PRESETS, type ReaderSource } from "@/lib/reader-sources";
import { getSourceQualityInsights, type SourceQualityInsight } from "@/lib/source-quality";
import { getSourceAutopilotGate, getSourcePortfolioSuggestions } from "@/lib/source-portfolio";
import { discoverReaderSource } from "@/lib/source-discovery";
import { createSupabaseServerClient } from "@/lib/supabase";
import { localize, type ReaderLocale } from "@/lib/reader-locale";
import { getReaderLocale } from "@/lib/reader-locale-server";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

async function signOut() {
  "use server";

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
}

const STATUS_COPY = {
  "migration-required": "Settings cannot be saved until the reader_digest_settings Supabase migration is applied.",
  "personalization-reset": "Learned preferences and interaction signals were reset.",
  "policy-gate-pending": "Recommendation Policy v2 remains in shadow mode until all ten-run activation criteria pass.",
  "save-failed": "Settings could not be saved. Check the server log for the database error.",
  saved: "Settings saved.",
  "source-invalid": "Source could not be saved. Check the URL, name, category, and priority.",
  "source-discovered": "Discovered source saved in Auto mode. It will be evaluated as a probe before normal selection.",
  "source-discovery-failed": "The source changed, already exists, or failed safety validation during confirmation.",
  "source-discovery-invalid": "Enter a valid HTTP or HTTPS website, article, RSS, or Atom URL.",
  "source-preset-saved": "Source preset applied.",
  "source-save-failed": "Source could not be saved. Check the server log for the database error.",
  "source-saved": "Source saved.",
  "sources-saved": "Sources saved.",
} as const;

const SUCCESS_STATUSES = new Set(["saved", "personalization-reset", "source-discovered", "source-preset-saved", "source-saved", "sources-saved"]);
const PRESET_CARD_CLASS =
  "h-auto min-h-20 w-full flex-col items-start gap-1 whitespace-normal px-3 py-2 text-left";
const SECTION_CARD_CLASS = "border-border/70 bg-card/70 shadow-sm ring-0";
const SECTION_HEADER_CLASS = "border-b border-border/60";
const SECTION_CONTENT_CLASS = "pt-1";

const DIGEST_PRESETS = [
  {
    id: "balanced",
    label: "Zrównoważony",
    description: "Szeroki przekrój dnia.",
    feedTargets: { geopolitics: 14, business: 6, ai: 4, software: 4, security: 2 },
    publishTopN: 30,
  },
  {
    id: "brief",
    label: "Krótki",
    description: "Mniej newsów i mniej szumu.",
    feedTargets: { geopolitics: 8, business: 4, ai: 3, software: 3, security: 2 },
    publishTopN: 20,
  },
  {
    id: "markets",
    label: "Rynki",
    description: "Najpierw biznes i geopolityka.",
    feedTargets: { geopolitics: 14, business: 12, ai: 1, software: 1, security: 2 },
    publishTopN: 30,
  },
  {
    id: "ai-tech",
    label: "AI + tech",
    description: "Modele, software i bezpieczeństwo.",
    feedTargets: { geopolitics: 6, business: 3, ai: 8, software: 8, security: 5 },
    publishTopN: 30,
  },
  {
    id: "security",
    label: "Bezpieczeństwo",
    description: "Zagrożenia i incydenty.",
    feedTargets: { geopolitics: 4, business: 2, ai: 2, software: 6, security: 16 },
    publishTopN: 30,
  },
] as const;

const KEYWORD_GROUPS = {
  avoid: [
    {
      id: "celebrity",
      label: "Celebrity noise",
      description: "Entertainment and personality-driven stories.",
      keywords: ["celebrity", "influencer", "royal family", "red carpet", "box office", "gossip"],
    },
    {
      id: "sports",
      label: "Sports",
      description: "Scores, teams, athletes, and leagues.",
      keywords: ["sports", "football", "soccer", "nba", "nfl", "tennis", "olympics"],
    },
    {
      id: "crypto-price",
      label: "Crypto price chatter",
      description: "Token-price and market-hype coverage.",
      keywords: ["bitcoin price", "crypto rally", "memecoin", "token", "airdrop", "nft"],
    },
    {
      id: "soft-launches",
      label: "Minor launches",
      description: "Low-signal product announcements.",
      keywords: ["launches", "teases", "rumor", "leak", "unboxing", "preview"],
    },
  ],
  prefer: [
    {
      id: "ai-infra",
      label: "AI infrastructure",
      description: "Chips, data centers, models, and AI platforms.",
      keywords: ["ai", "nvidia", "gpu", "semiconductor", "data center", "model", "inference"],
    },
    {
      id: "markets-policy",
      label: "Markets + policy",
      description: "Rates, central banks, energy, and regulators.",
      keywords: ["markets", "inflation", "central bank", "fed", "ecb", "energy", "regulation"],
    },
    {
      id: "security-incidents",
      label: "Security incidents",
      description: "Breaches, vulnerabilities, ransomware, and advisories.",
      keywords: ["security", "breach", "ransomware", "vulnerability", "cve", "exploit", "incident"],
    },
    {
      id: "engineering",
      label: "Engineering",
      description: "Developer tooling, cloud, open source, and platforms.",
      keywords: ["software", "developer", "open source", "cloud", "kubernetes", "database", "api"],
    },
    {
      id: "geopolitics",
      label: "Geopolitics",
      description: "Conflict, trade, sanctions, and international institutions.",
      keywords: ["china", "russia", "ukraine", "trade", "sanctions", "nato", "election"],
    },
  ],
} as const;

type DigestPresetId = (typeof DIGEST_PRESETS)[number]["id"];
type KeywordGroupKind = keyof typeof KEYWORD_GROUPS;
type KeywordGroupId = (typeof KEYWORD_GROUPS)[KeywordGroupKind][number]["id"];
type ActiveKeywordGroups = Record<KeywordGroupKind, KeywordGroupId[]>;
type SourceGroup = {
  enabledCount: number;
  id: Exclude<ReaderFeedId, "all">;
  label: string;
  sources: ReaderSource[];
};
type SourceFeed = {
  id: ReaderFeedId;
  label: string;
};
type SettingsTabId = "configuration" | "general" | "advanced" | "sources";

type SettingsPageProps = {
  searchParams?: Promise<{
    avoidKeywordGroup?: string | string[];
    discoveryUrl?: string | string[];
    preset?: string | string[];
    preferKeywordGroup?: string | string[];
    settingsTab?: string | string[];
    sourceFeed?: string | string[];
    status?: string | string[];
  }>;
};

const DIGEST_PRESET_IDS = new Set<DigestPresetId>(DIGEST_PRESETS.map((preset) => preset.id));
const KEYWORD_GROUP_IDS = {
  avoid: new Set(KEYWORD_GROUPS.avoid.map((group) => group.id)),
  prefer: new Set(KEYWORD_GROUPS.prefer.map((group) => group.id)),
} satisfies Record<KeywordGroupKind, Set<string>>;
const SOURCE_FEEDS = READER_FEEDS as readonly SourceFeed[];
const SETTINGS_TABS = [
  { id: "general", labels: ["Ogólne", "General"] },
  { id: "advanced", labels: ["Zaawansowane", "Advanced"] },
  { id: "sources", labels: ["Źródła", "Sources"] },
  { id: "configuration", labels: ["Konfiguracja", "Configuration"] },
] as const;
const SETTINGS_TAB_IDS = new Set<SettingsTabId>(SETTINGS_TABS.map((tab) => tab.id));

function firstSearchValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function allSearchValues(value: string | string[] | undefined) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function isSuccessStatus(status: string | undefined) {
  return status ? SUCCESS_STATUSES.has(status) : false;
}

function normalizeDigestPresetId(value: string | string[] | undefined): DigestPresetId | null {
  const presetId = firstSearchValue(value);

  return presetId && DIGEST_PRESET_IDS.has(presetId as DigestPresetId) ? (presetId as DigestPresetId) : null;
}

function normalizeSettingsTabId(value: string | string[] | undefined): SettingsTabId {
  const tabId = firstSearchValue(value);

  return tabId && SETTINGS_TAB_IDS.has(tabId as SettingsTabId) ? (tabId as SettingsTabId) : "general";
}

function normalizeSettingsSourceFeed(value: string | string[] | undefined): ReaderFeedId {
  return value ? normalizeReaderFeedId(value) : "geopolitics";
}

function settingsHref({
  avoidKeywordGroups = [],
  preset,
  preferKeywordGroups = [],
  sourceFeed,
  settingsTab,
}: {
  avoidKeywordGroups?: readonly KeywordGroupId[];
  preset?: DigestPresetId | null;
  preferKeywordGroups?: readonly KeywordGroupId[];
  settingsTab?: SettingsTabId;
  sourceFeed?: ReaderFeedId;
}) {
  const params = new URLSearchParams();

  if (settingsTab && settingsTab !== "general") {
    params.set("settingsTab", settingsTab);
  }

  if (preset) {
    params.set("preset", preset);
  }

  if (sourceFeed) {
    params.set("sourceFeed", sourceFeed);
  }

  for (const groupId of preferKeywordGroups) {
    params.append("preferKeywordGroup", groupId);
  }

  for (const groupId of avoidKeywordGroups) {
    params.append("avoidKeywordGroup", groupId);
  }

  const query = params.toString();
  return query ? `/settings?${query}` : "/settings";
}

function applyDigestPreset(settings: ReaderDigestSettings, presetId: DigestPresetId | null): ReaderDigestSettings {
  const preset = DIGEST_PRESETS.find((candidate) => candidate.id === presetId);

  if (!preset) {
    return settings;
  }

  return {
    ...settings,
    feedTargets: preset.feedTargets,
    publishTopN: preset.publishTopN,
  };
}

function normalizeKeywordGroupIds(kind: KeywordGroupKind, value: string | string[] | undefined): KeywordGroupId[] {
  const seen = new Set<KeywordGroupId>();
  const validIds: ReadonlySet<string> = KEYWORD_GROUP_IDS[kind];

  for (const groupId of allSearchValues(value)) {
    if (validIds.has(groupId)) {
      seen.add(groupId as KeywordGroupId);
    }
  }

  return [...seen];
}

function activeKeywordGroupsFromSettings(kind: KeywordGroupKind, keywords: readonly string[]): KeywordGroupId[] {
  const keywordSet = new Set(keywords.map((keyword) => keyword.trim().toLowerCase()).filter(Boolean));

  return KEYWORD_GROUPS[kind]
    .filter((group) => group.keywords.some((keyword) => keywordSet.has(keyword)))
    .map((group) => group.id);
}

function keywordsFromActiveGroups(kind: KeywordGroupKind, groupIds: readonly KeywordGroupId[]) {
  const activeGroupIds = new Set(groupIds);
  const seen = new Set<string>();

  return KEYWORD_GROUPS[kind]
    .filter((group) => activeGroupIds.has(group.id))
    .flatMap((group) => group.keywords)
    .map((keyword) => keyword.trim().toLowerCase())
    .filter((keyword) => {
      if (!keyword || seen.has(keyword)) {
        return false;
      }

      seen.add(keyword);
      return true;
    });
}

function groupedSources(sources: ReaderSource[]): SourceGroup[] {
  const groups = new Map<Exclude<ReaderFeedId, "all">, ReaderSource[]>();

  for (const feed of READER_FEEDS) {
    if (feed.id !== "all") {
      groups.set(feed.id, []);
    }
  }

  for (const source of sources) {
    groups.get(readerFeedForCategory(source.category))?.push(source);
  }

  return READER_FEEDS.filter((feed) => feed.id !== "all").map((feed) => {
    const groupSources = groups.get(feed.id) ?? [];

    return {
      ...feed,
      enabledCount: groupSources.filter((source) => source.enabled).length,
      sources: groupSources,
    };
  });
}

function visibleSourceGroups(groups: SourceGroup[], activeFeed: ReaderFeedId) {
  return activeFeed === "all" ? groups : groups.filter((group) => group.id === activeFeed);
}

function sourceTabCount(groups: SourceGroup[], feedId: ReaderFeedId) {
  if (feedId === "all") {
    return groups.reduce(
      (total, group) => ({
        enabled: total.enabled + group.enabledCount,
        sources: total.sources + group.sources.length,
      }),
      { enabled: 0, sources: 0 },
    );
  }

  const group = groups.find((candidate) => candidate.id === feedId);
  return { enabled: group?.enabledCount ?? 0, sources: group?.sources.length ?? 0 };
}

function NumberField({
  defaultValue,
  id,
  label,
  max,
  min,
  name,
}: {
  defaultValue: number;
  id?: string;
  label: string;
  max: number;
  min: number;
  name: string;
}) {
  const inputId = id ?? name;

  return (
    <div className="grid gap-2">
      <Label htmlFor={inputId}>{label}</Label>
      <Input id={inputId} name={name} type="number" min={min} max={max} defaultValue={defaultValue} />
    </div>
  );
}

function HiddenDigestAdvancedFields({ settings }: { settings: ReaderDigestSettings }) {
  return (
    <>
      <input type="hidden" name="freshnessWindowHours" value={settings.freshnessWindowHours} />
      <input type="hidden" name="minimumSourceCount" value={settings.minimumSourceCount} />
      <input type="hidden" name="maxStoriesPerSource" value={settings.maxStoriesPerSource} />
      <input type="hidden" name="readableOnly" value={settings.readableOnly ? "on" : "off"} />
      <input type="hidden" name="personalizationEnabled" value={settings.personalizationEnabled ? "on" : "off"} />
      <input type="hidden" name="implicitPersonalizationEnabled" value={settings.implicitPersonalizationEnabled ? "on" : "off"} />
      <input type="hidden" name="recommendationPolicyMode" value={settings.recommendationPolicyMode} />
      <input type="hidden" name="summaryMaxChars" value={settings.summaryMaxChars} />
      <input type="hidden" name="useAiSummaries" value={settings.useAiSummaries ? "on" : "off"} />
      <input type="hidden" name="sourcePortfolioMode" value={settings.sourcePortfolioMode} />
      <input type="hidden" name="sourceBudget" value={settings.sourceBudget} />
      <input type="hidden" name="sourceProbeCount" value={settings.sourceProbeCount} />
      <input type="hidden" name="sourceMinimumGeopolitics" value={settings.sourceCategoryMinimums.geopolitics} />
      <input type="hidden" name="sourceMinimumBusiness" value={settings.sourceCategoryMinimums.business} />
      <input type="hidden" name="sourceMinimumAi" value={settings.sourceCategoryMinimums.ai} />
      <input type="hidden" name="sourceMinimumSoftware" value={settings.sourceCategoryMinimums.software} />
      <input type="hidden" name="sourceMinimumSecurity" value={settings.sourceCategoryMinimums.security} />
    </>
  );
}

function HiddenDigestGeneralFields({
  activeKeywordGroups,
  settings,
}: {
  activeKeywordGroups: ActiveKeywordGroups;
  settings: ReaderDigestSettings;
}) {
  return (
    <>
      <input type="hidden" name="publishTopN" value={settings.publishTopN} />
      <input type="hidden" name="minimumImportanceScore" value={settings.minimumImportanceScore} />
      <input type="hidden" name="requireMajorSecurity" value={settings.requireMajorSecurity ? "on" : "off"} />
      <input type="hidden" name="feedTargetGeopolitics" value={settings.feedTargets.geopolitics} />
      <input type="hidden" name="feedTargetBusiness" value={settings.feedTargets.business} />
      <input type="hidden" name="feedTargetAi" value={settings.feedTargets.ai} />
      <input type="hidden" name="feedTargetSoftware" value={settings.feedTargets.software} />
      <input type="hidden" name="feedTargetSecurity" value={settings.feedTargets.security} />
      <input type="hidden" name="preferredKeywords" value={keywordsFromActiveGroups("prefer", activeKeywordGroups.prefer).join(", ")} />
      <input type="hidden" name="excludedKeywords" value={keywordsFromActiveGroups("avoid", activeKeywordGroups.avoid).join(", ")} />
    </>
  );
}

function sourceFieldName(fieldName: string, fieldNamePrefix?: string) {
  return fieldNamePrefix ? `${fieldNamePrefix}.${fieldName}` : fieldName;
}

function SourceFields({
  fieldNamePrefix,
  showEnabled = true,
  source,
}: {
  fieldNamePrefix?: string;
  showEnabled?: boolean;
  source?: ReaderSource;
}) {
  const sourceFieldId = source?.id ?? "new";

  return (
    <>
      {source ? <input type="hidden" name={sourceFieldName("id", fieldNamePrefix)} value={source.id} /> : null}
      <div className="grid min-w-0 gap-3 lg:grid-cols-[1fr_1.2fr]">
        <div className="grid min-w-0 gap-2">
          <Label htmlFor={`source-name-${sourceFieldId}`}>Name</Label>
          <Input
            id={`source-name-${sourceFieldId}`}
            name={sourceFieldName("name", fieldNamePrefix)}
            defaultValue={source?.name}
            required
            maxLength={200}
          />
        </div>
        <div className="grid min-w-0 gap-2">
          <Label htmlFor={`source-url-${sourceFieldId}`}>Feed URL</Label>
          <Input
            id={`source-url-${sourceFieldId}`}
            name={sourceFieldName("url", fieldNamePrefix)}
            type="url"
            defaultValue={source?.url}
            required
            maxLength={2000}
          />
        </div>
      </div>
      <div className="grid min-w-0 gap-3 lg:grid-cols-[1fr_7rem_auto] lg:items-end">
        <div className="grid min-w-0 gap-2">
          <Label htmlFor={`source-category-${sourceFieldId}`}>Category</Label>
          <Input
            id={`source-category-${sourceFieldId}`}
            name={sourceFieldName("category", fieldNamePrefix)}
            defaultValue={source?.category}
            required
            maxLength={200}
          />
        </div>
        <NumberField
          id={`source-priority-${sourceFieldId}`}
          name={sourceFieldName("priority", fieldNamePrefix)}
          label="Priority"
          min={1}
          max={5}
          defaultValue={source?.priority ?? 3}
        />
        {showEnabled ? (
          <label className="flex h-8 items-center gap-2 text-sm font-medium">
            <input
              className="size-4 accent-primary"
              type="checkbox"
              name={sourceFieldName("enabled", fieldNamePrefix)}
              defaultChecked={source?.enabled ?? true}
            />
            Enabled
          </label>
        ) : null}
      </div>
    </>
  );
}

function DigestPresetLinks({
  activePreset,
  activeKeywordGroups,
  activeSourceFeed,
  locale,
}: {
  activePreset: DigestPresetId | null;
  activeKeywordGroups: ActiveKeywordGroups;
  activeSourceFeed: ReaderFeedId;
  locale: ReaderLocale;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
      {DIGEST_PRESETS.map((preset) => {
        const active = preset.id === activePreset;

        return (
          <Link
            key={preset.id}
            className={cn(
              buttonVariants({ variant: active ? "default" : "outline" }),
              PRESET_CARD_CLASS,
            )}
            href={settingsHref({
              avoidKeywordGroups: activeKeywordGroups.avoid,
              preferKeywordGroups: activeKeywordGroups.prefer,
              preset: preset.id,
              sourceFeed: activeSourceFeed,
            })}
            scroll={false}
          >
            <span className="font-semibold">{localize(locale, preset.label, preset.id === "balanced" ? "Balanced" : preset.id === "brief" ? "Brief" : preset.id === "markets" ? "Markets" : preset.id === "ai-tech" ? "AI + tech" : "Security")}</span>
            <span className={cn("text-xs font-normal", active ? "text-primary-foreground/80" : "text-muted-foreground")}>
              {localize(locale, preset.description, preset.id === "balanced" ? "A broad overview of the day." : preset.id === "brief" ? "Fewer stories and less noise." : preset.id === "markets" ? "Business and geopolitics first." : preset.id === "ai-tech" ? "Models, software, and security." : "Threats and incidents.")}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

function SourcePresetControls({ activeSourceFeed }: { activeSourceFeed: ReaderFeedId }) {
  return (
    <form action={saveReaderSourcePreset} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <input type="hidden" name="sourceFeed" value={activeSourceFeed} />
      <input type="hidden" name="settingsTab" value="sources" />
      <div className="grid gap-2">
        <Label htmlFor="sourcePreset">Preset</Label>
        <select
          id="sourcePreset"
          name="sourcePreset"
          className="h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          defaultValue="essentials"
        >
          {SOURCE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>{preset.label}</option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="outline">Apply preset</Button>
    </form>
  );
}

function SourceTabs({
  activeFeed,
  activeKeywordGroups,
  activePreset,
  groups,
  locale,
}: {
  activeFeed: ReaderFeedId;
  activeKeywordGroups: ActiveKeywordGroups;
  activePreset: DigestPresetId | null;
  groups: SourceGroup[];
  locale: ReaderLocale;
}) {
  const sharedHrefParams = {
    avoidKeywordGroups: activeKeywordGroups.avoid,
    preferKeywordGroups: activeKeywordGroups.prefer,
    preset: activePreset,
    settingsTab: "sources" as const,
  };

  return (
    <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label={localize(locale, "Kategorie źródeł", "Source categories")}>
      {SOURCE_FEEDS.map((feed) => {
        const active = feed.id === activeFeed;
        const count = sourceTabCount(groups, feed.id);

        return (
          <Link
            key={feed.id}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-sm transition-all duration-300 ease-out",
              active
                ? "border-primary/35 bg-primary text-primary-foreground shadow-sm"
                : "bg-background/70 text-muted-foreground hover:border-primary/20 hover:bg-muted/60 hover:text-foreground",
            )}
            href={settingsHref({ ...sharedHrefParams, sourceFeed: feed.id })}
            scroll={false}
            aria-current={active ? "page" : undefined}
          >
            <span className="font-medium">{localize(locale, feed.label, feed.id === "all" ? "All" : feed.id === "geopolitics" ? "Geopolitics" : feed.id === "business" ? "Business" : feed.id === "ai" ? "AI" : feed.id === "software" ? "Software" : "Security")}</span>
            <span className={cn("text-xs tabular-nums", active ? "text-primary-foreground/75" : "text-muted-foreground")}>
              {count.enabled}/{count.sources}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function SettingsTabs({
  activeKeywordGroups,
  activePreset,
  activeSourceFeed,
  activeTab,
  locale,
}: {
  activeKeywordGroups: ActiveKeywordGroups;
  activePreset: DigestPresetId | null;
  activeSourceFeed: ReaderFeedId;
  activeTab: SettingsTabId;
  locale: ReaderLocale;
}) {
  return (
    <nav
      className="sticky top-3 z-20 grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-2xl border bg-background/90 p-1.5 shadow-sm backdrop-blur-xl"
      aria-label={localize(locale, "Sekcje ustawień", "Settings sections")}
    >
      {SETTINGS_TABS.map((tab) => {
        const active = tab.id === activeTab;

        return (
          <Link
            key={tab.id}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-10 min-w-0 items-center justify-center rounded-xl px-2 text-sm font-medium transition-all duration-300 ease-out",
              active
                ? "bg-card text-foreground shadow-sm ring-1 ring-foreground/5"
                : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
            )}
            href={settingsHref({
              avoidKeywordGroups: activeKeywordGroups.avoid,
              preferKeywordGroups: activeKeywordGroups.prefer,
              preset: activePreset,
              settingsTab: tab.id,
              sourceFeed: activeSourceFeed,
            })}
          >
            <span className="truncate">{localize(locale, tab.labels[0], tab.labels[1])}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function SourceEditor({
  fieldNamePrefix,
  quality,
  source,
}: {
  fieldNamePrefix: string;
  quality?: SourceQualityInsight;
  source: ReaderSource;
}) {
  const status = (
    <>
      {quality ? (
        <Badge className="hidden sm:inline-flex" variant={quality.recommendation === "keep" ? "secondary" : "outline"}>
          {quality.label}
        </Badge>
      ) : null}
      {source.validationStatus !== "valid" && source.validationStatus !== "unverified" ? (
        <Badge className="hidden sm:inline-flex" variant="outline">{source.validationStatus}</Badge>
      ) : null}
    </>
  );

  return (
    <SourceEditorShell
      category={source.category}
      defaultEnabled={source.enabled}
      defaultSelectionMode={source.selectionMode}
      enabledFieldName={sourceFieldName("enabled", fieldNamePrefix)}
      selectionModeFieldName={sourceFieldName("selectionMode", fieldNamePrefix)}
      sourceName={source.name}
      status={status}
      url={source.url}
    >
      <SourceFields fieldNamePrefix={fieldNamePrefix} showEnabled={false} source={source} />
    </SourceEditorShell>
  );
}

async function loadAdvancedSettings(userId: string, settings: ReturnType<typeof renderSettings>) {
  const [autopilotGate, recommendationGate, profile] = await Promise.all([
    getSourceAutopilotGate().catch(() => ({ automaticRunCount: 0, criteria: null, passed: false })),
    getRecommendationPolicyGate().catch(() => ({
      deterministicTieBreaks: false,
      eligibilityViolationCount: 0,
      explanationCoverage: 0,
      feedParity: false,
      pairedRunCount: 0,
      passed: false,
      reasons: ["Recommendation decision migration or shadow evidence is not available"],
      top20Overlap: 0,
    })),
    settings.then((config) => getFeedbackProfileForUser(userId, {
      includeImplicit: config.implicitPersonalizationEnabled,
    })),
  ]);
  return { autopilotGate, recommendationGate, learnedPreferences: summarizeFeedbackProfile(profile) };
}

async function ReadingStatistics({ userId, locale }: { userId: string; locale: ReaderLocale }) {
  const insights = await getReaderFeedInsights(userId).catch(() => null);
  if (!insights) {
    return <p className="p-4">{localize(locale, "Nie udało się pobrać statystyk.", "Could not load statistics.")}</p>;
  }
  return (
    <div className="grid gap-3 border-t px-4 py-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {[
          ["Impressions", String(insights.impressions)],
          ["Open rate", `${Math.round(insights.openRate * 100)}%`],
          ["Save rate", `${Math.round(insights.saveRate * 100)}%`],
          ["Feedback rate", `${Math.round(insights.feedbackRate * 100)}%`],
          ["Unread after 24h", String(insights.unreadAfter24Hours)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border bg-background/60 p-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      <details className="rounded-lg border bg-muted/20">
        <summary className="cursor-pointer list-none px-3 py-2 text-xs font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
          {localize(locale, "Metryki techniczne", "Technical metrics")}
        </summary>
        <div className="grid grid-cols-2 gap-2 border-t p-3 text-xs">
          <div>
            <p className="text-muted-foreground">Legacy events</p>
            <p className="mt-1 font-semibold tabular-nums">{insights.legacyEventCount}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Unattributed outcomes</p>
            <p className="mt-1 font-semibold tabular-nums">{insights.unattributedOutcomeCount}</p>
          </div>
        </div>
      </details>
      {insights.ignoredTopics.length || insights.ignoredSources.length ? (
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div><p className="font-medium">Often reduced topics</p><p className="text-muted-foreground">{insights.ignoredTopics.map((item) => `${item.label} (${item.value})`).join(", ") || "None yet"}</p></div>
          <div><p className="font-medium">Often reduced sources</p><p className="text-muted-foreground">{insights.ignoredSources.map((item) => `${item.label} (${item.value})`).join(", ") || "None yet"}</p></div>
        </div>
      ) : null}
    </div>
  );
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const user = await requireCurrentReader();
  const rawSearchParams = await searchParams;
  const activeSettingsTab = normalizeSettingsTabId(rawSearchParams?.settingsTab);
  const activeSourceFeed = normalizeSettingsSourceFeed(rawSearchParams?.sourceFeed);
  const activePreset = normalizeDigestPresetId(rawSearchParams?.preset);
  const discoveryUrl = firstSearchValue(rawSearchParams?.discoveryUrl)?.slice(0, 2_000) || "";
  const queryKeywordGroups: ActiveKeywordGroups = {
    avoid: normalizeKeywordGroupIds("avoid", rawSearchParams?.avoidKeywordGroup),
    prefer: normalizeKeywordGroupIds("prefer", rawSearchParams?.preferKeywordGroup),
  };
  const settingsRead = renderSettings(user.id);
  const showSources = activeSettingsTab === "sources";
  const [locale, savedSettings, sources, sourceQuality, sourceSuggestions, advanced, discoveryResult] = await Promise.all([
    getReaderLocale(),
    settingsRead,
    showSources ? getReaderSources() : [],
    showSources ? getSourceQualityInsights(user.id) : new Map<string, SourceQualityInsight>(),
    showSources ? getSourcePortfolioSuggestions().catch(() => []) : [],
    activeSettingsTab === "advanced" ? loadAdvancedSettings(user.id, settingsRead) : null,
    showSources && discoveryUrl
      ? discoverReaderSource(discoveryUrl)
          .then((proposal) => ({ error: null, proposal }))
          .catch((error: unknown) => ({
            error: error instanceof Error ? error.message : "Source discovery failed.",
            proposal: null,
          }))
      : Promise.resolve({ error: null, proposal: null }),
  ]);
  const settings = applyDigestPreset(savedSettings, activePreset);
  const activeKeywordGroups: ActiveKeywordGroups = {
    avoid: allSearchValues(rawSearchParams?.avoidKeywordGroup).length
      ? queryKeywordGroups.avoid
      : activeKeywordGroupsFromSettings("avoid", settings.excludedKeywords),
    prefer: allSearchValues(rawSearchParams?.preferKeywordGroup).length
      ? queryKeywordGroups.prefer
      : activeKeywordGroupsFromSettings("prefer", settings.preferredKeywords),
  };
  const sourceGroups = groupedSources(sources);
  const shownSourceGroups = visibleSourceGroups(sourceGroups, activeSourceFeed);
  const shownSourceCount = shownSourceGroups.reduce((total, group) => total + group.sources.length, 0);
  const sourceCounts = sourceTabCount(sourceGroups, "all");
  const hasNvidiaKey = hasNvidiaSummaryConfig();
  const rawStatus = firstSearchValue(rawSearchParams?.status);
  const statusCopy = rawStatus && rawStatus in STATUS_COPY ? STATUS_COPY[rawStatus as keyof typeof STATUS_COPY] : null;
  let sourceFieldIndex = 0;

  return (
    <RecentPage header={(
      <AppNavbar
        email={user.email || "Reader"}
        mobileContext={localize(locale, "Ustawienia", "Settings")}
        signOut={signOut}
      />
    )}>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-5 sm:px-6 sm:py-7">
      <PageHeader
        backHref={null}
        title={localize(locale, "Ustawienia", "Settings")}
        description={localize(locale, "Dostosuj digest, źródła i sposób czytania.", "Adjust your digest, sources, and reading experience.")}
      />

      <EditionNotifications publicKey={pushConfig()?.publicKey} />

      {statusCopy ? (
        <Alert variant={isSuccessStatus(rawStatus) ? "default" : "destructive"}>
          <AlertDescription>{statusCopy}</AlertDescription>
        </Alert>
      ) : null}

      <SettingsTabs
        activeKeywordGroups={activeKeywordGroups}
        activePreset={activePreset}
        activeSourceFeed={activeSourceFeed}
        activeTab={activeSettingsTab}
        locale={locale}
      />

      {activeSettingsTab === "configuration" ? (
        <Card className={SECTION_CARD_CLASS}>
          <CardHeader className={SECTION_HEADER_CLASS}>
            <CardTitle>{localize(locale, "Podsumowanie AI na stronie Dzisiaj", "AI summary on Today")}</CardTitle>
            <CardDescription>
              {localize(locale,
                "Przy włączonym streamingu gotowy tekst pojawia się razem z wydaniem. Możesz czytać wiadomości, zanim podsumowanie się załaduje. Wybór dotyczy tylko Twojego konta.",
                "Streaming delivers the saved summary with the edition. You can read stories while it loads. This setting applies only to your account.")}
            </CardDescription>
          </CardHeader>
          <CardContent className={SECTION_CONTENT_CLASS}>
            <form action={saveReaderConfiguration} className="grid gap-4">
              <label className="grid gap-2 text-sm font-medium">
                {localize(locale, "Strumieniowe ładowanie podsumowania", "Summary streaming")}
                <select name="streamBrief" className="h-11 w-full rounded-lg border bg-background px-3 sm:max-w-sm"
                  defaultValue={savedSettings.streamBrief == null ? "default" : savedSettings.streamBrief ? "on" : "off"}>
                  <option value="default">{process.env.READER_STREAM_BRIEF === "1"
                    ? localize(locale, "Domyślne (włączone)", "Default (on)")
                    : localize(locale, "Domyślne (wyłączone)", "Default (off)")}</option>
                  <option value="on">{localize(locale, "Włączone", "On")}</option>
                  <option value="off">{localize(locale, "Wyłączone", "Off")}</option>
                </select>
              </label>
              <Button type="submit" className="sm:justify-self-start" size="lg">
                <Save aria-hidden="true" />
                {localize(locale, "Zapisz konfigurację", "Save configuration")}
              </Button>
              {rawStatus === "configuration-saved" && <p role="status" className="text-sm">
                {localize(locale, "Zapisano konfigurację.", "Configuration saved.")}
              </p>}
              {rawStatus === "configuration-error" && <p role="alert" className="text-sm text-destructive">
                {localize(locale, "Nie udało się zapisać konfiguracji. Spróbuj ponownie.", "Could not save configuration. Try again.")}
              </p>}
            </form>
          </CardContent>
        </Card>
      ) : null}

      {activeSettingsTab === "general" ? (
        <div className="settings-panel grid gap-4">
          <Card className={SECTION_CARD_CLASS}>
            <CardHeader className={SECTION_HEADER_CLASS}>
              <CardTitle>{localize(locale, "Wygląd i język", "Appearance and language")}</CardTitle>
              <CardDescription>{localize(locale, "Te ustawienia obowiązują w całej aplikacji.", "These settings apply across the entire app.")}</CardDescription>
            </CardHeader>
            <CardContent className={SECTION_CONTENT_CLASS}>
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <p className="text-sm font-medium">{localize(locale, "Język", "Language")}</p>
                  <LanguageToggle />
                  <p className="text-sm text-muted-foreground">
                    {localize(locale, "Interfejs zmieni się od razu. AI użyje wybranego języka od następnego pobrania.", "The interface changes immediately. AI will use this language from the next news update.")}
                  </p>
                </div>
                <div className="grid gap-1.5">
                  <p className="text-sm font-medium">{localize(locale, "Motyw", "Theme")}</p>
                  <ThemeToggle />
                </div>
              </div>
              <form action={signOut} className="mt-3 border-t pt-3 md:hidden">
                <Button type="submit" variant="outline" size="lg" className="w-full">
                  <LogOut aria-hidden="true" />
                  {localize(locale, "Wyloguj się", "Sign out")}
                </Button>
              </form>
            </CardContent>
          </Card>

          <details className={cn("settings-disclosure group rounded-xl", SECTION_CARD_CLASS)}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <div>
                <p className="font-medium">{localize(locale, "Statystyki czytania", "Reading statistics")}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{localize(locale, "Prywatne sygnały aktywności z ostatnich 180 dni.", "Private activity signals from the last 180 days.")}</p>
              </div>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <Suspense fallback={<p className="p-4" role="status">{localize(locale, "Ładowanie statystyk…", "Loading statistics…")}</p>}>
              <ReadingStatistics userId={user.id} locale={locale} />
            </Suspense>
          </details>

          <form
            key={`digest-general-${activePreset ?? "saved"}-${activeKeywordGroups.prefer.join(".")}-${activeKeywordGroups.avoid.join(".")}`}
            action={saveReaderDigestSettings}
            className="grid gap-4"
          >
            <input type="hidden" name="settingsTab" value="general" />
            <HiddenDigestAdvancedFields settings={settings} />

            <Card className={SECTION_CARD_CLASS}>
              <CardHeader className={SECTION_HEADER_CLASS}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                  <CardTitle>{localize(locale, "Gotowe ustawienia", "Presets")}</CardTitle>
                  <CardDescription>{localize(locale, "Wybierz proporcje newsów dopasowane do sposobu czytania.", "Choose a news mix that matches how you read.")}</CardDescription>
                  </div>
                  {activePreset ? <Badge variant="secondary">{localize(locale, "preset oczekuje", "preset pending")}</Badge> : null}
                </div>
              </CardHeader>
              <CardContent className={SECTION_CONTENT_CLASS}>
                <DigestPresetLinks
                  activeKeywordGroups={activeKeywordGroups}
                  activePreset={activePreset}
                  activeSourceFeed={activeSourceFeed}
                  locale={locale}
                />
              </CardContent>
            </Card>

            <Card className={SECTION_CARD_CLASS}>
              <CardHeader className={SECTION_HEADER_CLASS}>
                <CardTitle>{localize(locale, "Rozmiar digestu", "Digest size")}</CardTitle>
                <CardDescription>{localize(locale, "Ustal liczbę newsów i minimalny wynik publikacji.", "Set the number of stories and the minimum publication score.")}</CardDescription>
              </CardHeader>
              <CardContent className={cn(SECTION_CONTENT_CLASS, "grid gap-4")}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <NumberField name="publishTopN" label={localize(locale, "Newsów w digescie", "Stories in the digest")} min={5} max={100} defaultValue={settings.publishTopN} />
                  <NumberField
                    name="minimumImportanceScore"
                    label={localize(locale, "Minimalny wynik", "Minimum score")}
                    min={0}
                    max={100}
                    defaultValue={settings.minimumImportanceScore}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    className="size-4 accent-primary"
                    type="checkbox"
                    name="requireMajorSecurity"
                    defaultChecked={settings.requireMajorSecurity}
                  />
                  {localize(locale, "Tylko ważne wiadomości o bezpieczeństwie", "Only major security stories")}
                </label>
              </CardContent>
            </Card>

            <Card className={SECTION_CARD_CLASS}>
              <CardHeader className={SECTION_HEADER_CLASS}>
                <CardTitle>{localize(locale, "Limity kategorii", "Category limits")}</CardTitle>
                <CardDescription>
                  {localize(locale, "Ustal maksymalną liczbę newsów z każdej kategorii. Wartość 0 wyłącza kategorię.", "Set the maximum number of stories per category. A value of 0 disables a category.")}
                </CardDescription>
              </CardHeader>
              <CardContent className={SECTION_CONTENT_CLASS}>
                <FeedTargetSliders feedTargets={settings.feedTargets} />
                {Object.values(settings.feedTargets).reduce((a,b)=>a+b,0)<settings.publishTopN && <p className="text-sm">{localize(locale,"Suma limitów działów jest niższa od limitu wydania.","Section limits add up to less than the issue limit.")}</p>}
              </CardContent>
            </Card>

            <Card className={SECTION_CARD_CLASS}>
              <CardHeader className={SECTION_HEADER_CLASS}>
                <CardTitle>{localize(locale, "Preferencje tematów", "Topic preferences")}</CardTitle>
                <CardDescription>{localize(locale, "Wybierz tematy, których chcesz widzieć więcej lub mniej.", "Choose the topics you want to see more or less often.")}</CardDescription>
              </CardHeader>
              <CardContent className={cn(SECTION_CONTENT_CLASS, "grid gap-4")}>
                <KeywordGroupManager
                  activeAvoidGroupIds={activeKeywordGroups.avoid}
                  activePreferGroupIds={activeKeywordGroups.prefer}
                  avoidGroups={KEYWORD_GROUPS.avoid}
                  preferGroups={KEYWORD_GROUPS.prefer}
                />
              </CardContent>
            </Card>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/95 px-3 py-3 shadow-sm md:sticky md:bottom-3 md:z-20 md:shadow-lg md:backdrop-blur">
              <p className="text-xs text-muted-foreground">{localize(locale, "Zapisz wszystkie zmiany z tej sekcji.", "Save all changes from this section.")}</p>
              <Button type="submit" size="lg">
                <Save aria-hidden="true" />
                {localize(locale, "Zapisz ustawienia", "Save settings")}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {advanced ? (
        <form action={saveReaderDigestSettings} className="settings-panel grid gap-4">
          <input type="hidden" name="settingsTab" value="advanced" />
          <HiddenDigestGeneralFields activeKeywordGroups={activeKeywordGroups} settings={settings} />

          <Card className={SECTION_CARD_CLASS}>
            <CardHeader className={SECTION_HEADER_CLASS}>
              <CardTitle>Quality controls</CardTitle>
              <CardDescription>Trade breadth for fresher, better-confirmed, and more diverse stories.</CardDescription>
            </CardHeader>
            <CardContent className={cn(SECTION_CONTENT_CLASS, "grid gap-4")}>
              <div className="grid gap-4 sm:grid-cols-3">
                <NumberField
                  name="freshnessWindowHours"
                  label="Freshness window (hours)"
                  min={6}
                  max={336}
                  defaultValue={settings.freshnessWindowHours}
                />
                <NumberField
                  name="minimumSourceCount"
                  label="Minimum source matches"
                  min={1}
                  max={10}
                  defaultValue={settings.minimumSourceCount}
                />
                <NumberField
                  name="maxStoriesPerSource"
                  label="Stories per source"
                  min={1}
                  max={20}
                  defaultValue={settings.maxStoriesPerSource}
                />
              </div>
              <label className="flex items-start gap-3 rounded-lg border bg-muted/20 p-3 text-sm">
                <input
                  className="mt-0.5 size-4 accent-primary"
                  type="checkbox"
                  name="readableOnly"
                  defaultChecked={settings.readableOnly}
                />
                <span>
                  <span className="block font-medium">Written articles only</span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                    Reject audio-only, video-only, teaser, and empty pages. Articles with optional audio remain eligible when they contain full text.
                  </span>
                </span>
              </label>
              <p className="rounded-lg border bg-muted/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                A 48–72 hour window and one source match work well for speed. Raise source matches to 2 for a stricter,
                better-confirmed digest; the per-source limit prevents one publisher from dominating the result.
              </p>
            </CardContent>
          </Card>

          <Card className={SECTION_CARD_CLASS}>
            <CardHeader className={SECTION_HEADER_CLASS}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Source Portfolio</CardTitle>
                <Badge variant={advanced.autopilotGate.passed ? "secondary" : "outline"}>
                  {advanced.autopilotGate.passed ? "10-run gate passed" : `${advanced.autopilotGate.automaticRunCount}/10 automatic runs`}
                </Badge>
              </div>
              <CardDescription>Keep source selection manual, inspect shadow suggestions, or opt into guarded automatic selection.</CardDescription>
            </CardHeader>
            <CardContent className={cn(SECTION_CONTENT_CLASS, "grid gap-4")}>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="grid gap-2">
                  <Label htmlFor="sourcePortfolioMode">Portfolio behavior</Label>
                  <select
                    id="sourcePortfolioMode"
                    name="sourcePortfolioMode"
                    className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm shadow-xs"
                    defaultValue={settings.sourcePortfolioMode}
                  >
                    <option value="manual">Manual</option>
                    <option value="advisory">Advisory (shadow)</option>
                    <option value="automatic">Automatic (opt-in)</option>
                  </select>
                </div>
                <NumberField name="sourceBudget" label="Source budget" min={5} max={200} defaultValue={settings.sourceBudget} />
                <NumberField name="sourceProbeCount" label="Probe slots" min={0} max={10} defaultValue={settings.sourceProbeCount} />
              </div>
              <div className="grid gap-3 sm:grid-cols-5">
                <NumberField name="sourceMinimumGeopolitics" label="Geopolitics min." min={0} max={50} defaultValue={settings.sourceCategoryMinimums.geopolitics} />
                <NumberField name="sourceMinimumBusiness" label="Business min." min={0} max={50} defaultValue={settings.sourceCategoryMinimums.business} />
                <NumberField name="sourceMinimumAi" label="AI min." min={0} max={50} defaultValue={settings.sourceCategoryMinimums.ai} />
                <NumberField name="sourceMinimumSoftware" label="Software min." min={0} max={50} defaultValue={settings.sourceCategoryMinimums.software} />
                <NumberField name="sourceMinimumSecurity" label="Security min." min={0} max={50} defaultValue={settings.sourceCategoryMinimums.security} />
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Automatic mode changes at most 20% of the previous successful portfolio, preserves hard source modes and category minimums, and falls back safely if portfolio selection fails.
              </p>
            </CardContent>
          </Card>

          <Card className={SECTION_CARD_CLASS}>
            <CardHeader className={SECTION_HEADER_CLASS}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Recommendation Policy</CardTitle>
                <Badge variant={advanced.recommendationGate.passed ? "secondary" : "outline"}>
                  {advanced.recommendationGate.passed ? "v2 activation gate passed" : `${advanced.recommendationGate.pairedRunCount}/10 paired runs`}
                </Badge>
              </div>
              <CardDescription>Run v2 beside v1, activate it after the evidence gate, or force the emergency v1 rollback.</CardDescription>
            </CardHeader>
            <CardContent className={cn(SECTION_CONTENT_CLASS, "grid gap-3")}>
              <div className="grid gap-2">
                <Label htmlFor="recommendationPolicyMode">Production policy</Label>
                <select
                  id="recommendationPolicyMode"
                  name="recommendationPolicyMode"
                  className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm shadow-xs"
                  defaultValue={settings.recommendationPolicyMode}
                >
                  <option value="shadow">v1 production + v2 shadow</option>
                  <option value="v2" disabled={!advanced.recommendationGate.passed}>v2 production</option>
                  <option value="v1">Emergency v1 rollback</option>
                </select>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Top-20 overlap {(advanced.recommendationGate.top20Overlap * 100).toFixed(0)}% · explanation coverage {(advanced.recommendationGate.explanationCoverage * 100).toFixed(0)}% · eligibility violations {advanced.recommendationGate.eligibilityViolationCount}. Personalization remains capped at +/−6 in digest selection and +/−9 in Reader ranking.
              </p>
              {!advanced.recommendationGate.passed && advanced.recommendationGate.reasons.length ? (
                <p className="text-xs leading-relaxed text-muted-foreground">Waiting for: {advanced.recommendationGate.reasons.join("; ")}.</p>
              ) : null}
            </CardContent>
          </Card>

          <Card className={SECTION_CARD_CLASS}>
            <CardHeader className={SECTION_HEADER_CLASS}>
              <CardTitle>Learned preferences</CardTitle>
              <CardDescription>Control how explicit feedback and reading behavior influence both the Digest Builder and Reader ranking.</CardDescription>
            </CardHeader>
            <CardContent className={cn(SECTION_CONTENT_CLASS, "grid gap-4")}>
              <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                <input
                  className="mt-0.5 size-4 accent-primary"
                  type="checkbox"
                  name="personalizationEnabled"
                  defaultChecked={settings.personalizationEnabled}
                />
                <span><span className="block font-medium">Use More / Less feedback</span><span className="mt-1 block text-xs text-muted-foreground">Explicit choices adjust selection without bypassing quality and security filters.</span></span>
              </label>
              <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                <input
                  className="mt-0.5 size-4 accent-primary"
                  type="checkbox"
                  name="implicitPersonalizationEnabled"
                  defaultChecked={settings.implicitPersonalizationEnabled}
                />
                <span><span className="block font-medium">Learn from reading behavior (experimental)</span><span className="mt-1 block text-xs text-muted-foreground">Uses only positive, deduplicated opens, reads, and saves after at least five distinct stories. No click is never treated as negative feedback.</span></span>
              </label>
              <div className="grid gap-3 rounded-lg border bg-muted/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">Current evidence</p>
                  <Badge variant="outline">{advanced.learnedPreferences.evidenceCount} signals</Badge>
                </div>
                <div className="grid gap-2 text-xs sm:grid-cols-3">
                  <div><p className="font-medium">Topics</p><p className="mt-1 text-muted-foreground">{advanced.learnedPreferences.feeds.map((item) => `${item.label} ${item.score > 0 ? "+" : ""}${item.score.toFixed(1)}`).join(", ") || "Not enough feedback yet"}</p></div>
                  <div><p className="font-medium">Sources</p><p className="mt-1 text-muted-foreground">{advanced.learnedPreferences.sources.map((item) => `${item.label} ${item.score > 0 ? "+" : ""}${item.score.toFixed(1)}`).join(", ") || "Not enough feedback yet"}</p></div>
                  <div><p className="font-medium">Keywords</p><p className="mt-1 text-muted-foreground">{advanced.learnedPreferences.keywords.map((item) => `${item.label} ${item.score > 0 ? "+" : ""}${item.score.toFixed(1)}`).join(", ") || "Not enough feedback yet"}</p></div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
                  <span>{advanced.learnedPreferences.explicitEvidenceCount} explicit · {advanced.learnedPreferences.implicitEvidenceCount} behavioral</span>
                  <Button type="submit" variant="outline" size="sm" formAction={resetPersonalization} formNoValidate>
                    Reset learned data
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className={SECTION_CARD_CLASS}>
            <CardHeader className={SECTION_HEADER_CLASS}>
              <CardTitle>Summary generation</CardTitle>
              <CardDescription>Fine tune fast-read length and AI-generated short summaries.</CardDescription>
            </CardHeader>
            <CardContent className={cn(SECTION_CONTENT_CLASS, "grid gap-4")}>
              <NumberField name="summaryMaxChars" label="Fast-read length" min={180} max={5000} defaultValue={settings.summaryMaxChars} />
              <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <input
                  className="size-4 accent-primary"
                  type="checkbox"
                  name="useAiSummaries"
                  defaultChecked={settings.useAiSummaries}
                />
                NVIDIA short summaries
                <Badge variant={hasNvidiaKey ? "secondary" : "outline"}>{hasNvidiaKey ? "key set" : "key missing"}</Badge>
              </label>
            </CardContent>
          </Card>

          <div className="sticky bottom-20 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/95 px-3 py-3 shadow-lg backdrop-blur md:bottom-3">
            <p className="text-xs text-muted-foreground">{localize(locale, "Zapisz ustawienia zaawansowane.", "Save advanced settings.")}</p>
            <Button type="submit" size="lg">
              <Save aria-hidden="true" />
              Save advanced settings
            </Button>
          </div>
        </form>
      ) : null}

      {activeSettingsTab === "sources" ? (
        <Card className={cn("settings-panel", SECTION_CARD_CLASS)}>
          <CardHeader className={SECTION_HEADER_CLASS}>
            <CardTitle>Sources</CardTitle>
            <CardDescription>
              {sourceCounts.enabled} of {sourceCounts.sources} feeds are active. Switch them on or off, then save once.
            </CardDescription>
          </CardHeader>
          <CardContent className={cn(SECTION_CONTENT_CLASS, "grid min-w-0 gap-4")}>
            <details
              className="settings-disclosure group rounded-2xl border border-primary/20 bg-primary/[0.04]"
              open={Boolean(discoveryUrl)}
            >
              <summary className="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                <span className="inline-flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                  <Plus className="size-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">Add a source</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">Paste any website or feed address — the reader will find the RSS or Atom feed.</span>
                </span>
                <ChevronDown className="size-4 text-muted-foreground transition-transform duration-300 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="grid gap-4 border-t border-primary/15 p-4">
                <form action={startSourceDiscovery} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                  <input type="hidden" name="sourceFeed" value={activeSourceFeed} />
                  <input type="hidden" name="settingsTab" value="sources" />
                  <div className="grid gap-2">
                    <Label htmlFor="source-discovery-url">Website or feed URL</Label>
                    <Input
                      id="source-discovery-url"
                      name="discoveryUrl"
                      type="url"
                      required
                      maxLength={2000}
                      defaultValue={discoveryUrl}
                      placeholder="https://example.com/news"
                    />
                  </div>
                  <Button type="submit" size="lg">
                    <Rss aria-hidden="true" />
                    Find feed
                  </Button>
                </form>

                {discoveryResult.error ? (
                  <Alert variant="destructive"><AlertDescription>{discoveryResult.error}</AlertDescription></Alert>
                ) : null}

                {discoveryResult.proposal ? (
                  <form action={confirmSourceDiscovery} className="grid gap-3 rounded-xl border bg-background p-3">
                    <input type="hidden" name="sourceFeed" value={activeSourceFeed} />
                    <input type="hidden" name="settingsTab" value="sources" />
                    <input type="hidden" name="discoveryUrl" value={discoveryUrl} />
                    <input type="hidden" name="feedUrl" value={discoveryResult.proposal.feedUrl} />
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="secondary">{discoveryResult.proposal.feedType.toUpperCase()}</Badge>
                      <Badge variant="outline">{discoveryResult.proposal.language}</Badge>
                      <Badge variant="outline">{discoveryResult.proposal.sampleItemCount} sample items</Badge>
                      {discoveryResult.proposal.alreadyExists ? <Badge variant="destructive">Already exists</Badge> : null}
                    </div>
                    <p className="break-all text-xs text-muted-foreground">{discoveryResult.proposal.feedUrl}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="grid gap-2">
                        <Label htmlFor="discovery-name">Name</Label>
                        <Input id="discovery-name" name="name" required maxLength={200} defaultValue={discoveryResult.proposal.name} />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="discovery-category">Category</Label>
                        <Input id="discovery-category" name="category" required maxLength={200} defaultValue={discoveryResult.proposal.category} />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" disabled={discoveryResult.proposal.alreadyExists}>Add this source</Button>
                    </div>
                  </form>
                ) : null}

                <div className="grid gap-2 border-t border-primary/10 pt-3 sm:grid-cols-2">
                  <details className="settings-disclosure group/manual rounded-xl border bg-background/70">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                      Enter feed details manually
                      <ChevronDown className="size-4 text-muted-foreground transition-transform duration-300 group-open/manual:rotate-180" aria-hidden="true" />
                    </summary>
                    <form action={saveReaderSource} className="grid gap-3 border-t p-3">
                      <input type="hidden" name="sourceFeed" value={activeSourceFeed} />
                      <input type="hidden" name="settingsTab" value="sources" />
                      <SourceFields />
                      <div className="flex justify-end">
                        <Button type="submit">
                          <Plus aria-hidden="true" />
                          Add source
                        </Button>
                      </div>
                    </form>
                  </details>

                  <details className="settings-disclosure group/preset rounded-xl border bg-background/70">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                      Use a source preset
                      <ChevronDown className="size-4 text-muted-foreground transition-transform duration-300 group-open/preset:rotate-180" aria-hidden="true" />
                    </summary>
                    <div className="border-t p-3">
                      <SourcePresetControls activeSourceFeed={activeSourceFeed} />
                    </div>
                  </details>
                </div>
              </div>
            </details>

            {sourceSuggestions.length ? (
              <details className="settings-disclosure group/suggestions rounded-xl border bg-muted/20">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
                  <span className="text-sm font-medium">Suggested changes <Badge variant="secondary" className="ml-1.5">{sourceSuggestions.length}</Badge></span>
                  <ChevronDown className="size-4 text-muted-foreground transition-transform duration-300 group-open/suggestions:rotate-180" aria-hidden="true" />
                </summary>
                <div className="grid gap-2 border-t p-3">
                  {sourceSuggestions.map((suggestion) => (
                    <div key={suggestion.decisionId} className="grid gap-2 rounded-lg border bg-background p-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{suggestion.action === "add" ? "Add" : "Remove"}: {suggestion.sourceName}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Score {suggestion.score.toFixed(1)} · confidence {Math.round(suggestion.confidence * 100)}% · {suggestion.runCount} runs · {suggestion.reasons.join("; ")}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <form action={applyPortfolioSuggestion}><input type="hidden" name="decisionId" value={suggestion.decisionId} /><Button type="submit" size="sm">Apply</Button></form>
                        <form action={dismissPortfolioSuggestion}><input type="hidden" name="decisionId" value={suggestion.decisionId} /><Button type="submit" size="sm" variant="ghost">Dismiss</Button></form>
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}

            <section className="grid min-w-0 gap-3">
              <h2 className="text-sm font-semibold">Your sources</h2>
              <SourceTabs
                activeFeed={activeSourceFeed}
                activeKeywordGroups={activeKeywordGroups}
                activePreset={activePreset}
                groups={sourceGroups}
                locale={locale}
              />
            </section>

            <form
              action={saveReaderSources}
              className="grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-3"
            >
              <input type="hidden" name="sourceFeed" value={activeSourceFeed} />
              <input type="hidden" name="settingsTab" value="sources" />
              <input type="hidden" name="sourceCount" value={shownSourceCount} />
              <section
                className="grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-3"
              >
                <div
                  className="grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-3"
                >
                  {shownSourceGroups.map((group) =>
                    group.sources.length ? (
                      <section
                        key={group.id}
                        className="grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-2"
                      >
                        {activeSourceFeed === "all" ? (
                          <div className="flex items-center justify-between gap-3 px-1 pt-1">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</h3>
                            <span className="text-xs tabular-nums text-muted-foreground">{group.enabledCount}/{group.sources.length} active</span>
                          </div>
                        ) : null}
                        <div
                          className="grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-2"
                        >
                          {group.sources.map((source) => {
                            const fieldNamePrefix = `sources.${sourceFieldIndex}`;
                            sourceFieldIndex += 1;

                            return (
                              <SourceEditor
                                key={source.id}
                                fieldNamePrefix={fieldNamePrefix}
                                quality={sourceQuality.get(source.id) || sourceQuality.get(source.url)}
                                source={source}
                              />
                            );
                          })}
                        </div>
                      </section>
                    ) : null,
                  )}
                </div>
              </section>

              <div className="sticky bottom-20 z-10 flex items-center justify-between gap-3 rounded-2xl border bg-background/90 px-3 py-2.5 shadow-lg backdrop-blur-xl md:bottom-3">
                <p className="min-w-0 truncate text-xs text-muted-foreground">Unsaved switch and detail changes stay in this list.</p>
                <Button className="shrink-0" type="submit" size="lg" disabled={!shownSourceCount}>
                  <Save aria-hidden="true" />
                  Save changes
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </main>
    </RecentPage>
  );
}
