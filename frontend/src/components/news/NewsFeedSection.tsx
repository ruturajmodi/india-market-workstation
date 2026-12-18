import React, { useMemo, useState } from 'react';
import { ExternalLink, Newspaper, RefreshCw, Search } from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import { NewsCategory, NewsFeedResponse } from '../../types/newsAlerts';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { LoadingState } from '../common/LoadingState';
import { StatusBadge } from '../common/StatusBadge';

interface NewsFeedSectionProps {
  feed: NewsFeedResponse | null;
  loading: boolean;
  onRefresh: () => void;
  onSelectStock: (symbol: string) => void;
}

const NEWS_CATEGORIES: Array<{ id: 'ALL' | NewsCategory; label: string }> = [
  { id: 'ALL', label: 'All News' },
  { id: 'STOCKS', label: 'Stocks' },
  { id: 'POLICIES', label: 'Policies' },
  { id: 'RBI', label: 'RBI' },
  { id: 'COMING_UP', label: 'Coming up' },
  { id: 'CORPORATE_RESULTS', label: 'Corporate results' },
  { id: 'ECONOMIC_EVENTS', label: 'Economic events' },
  { id: 'GLOBAL_MARKETS', label: 'Global markets' },
];

const OFFICIAL_FALLBACK_LINKS = [
  { label: 'RBI Press Releases', url: 'https://rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx' },
  { label: 'NSE Corporate Announcements', url: 'https://www.nseindia.com/companies-listing/corporate-filings-announcements' },
  { label: 'NSE Financial Results Calendar', url: 'https://www.nseindia.com/companies-listing/corporate-filings-event-calendar' },
  { label: 'BSE Corporate Filings', url: 'https://www.bseindia.com/corporates/ann.html' },
  { label: 'Livemint Markets', url: 'https://www.livemint.com/market' },
  { label: 'Economic Times Markets', url: 'https://economictimes.indiatimes.com/markets' },
];

export const NewsFeedSection: React.FC<NewsFeedSectionProps> = ({
  feed,
  loading,
  onRefresh,
  onSelectStock,
}) => {
  const [activeCategory, setActiveCategory] = useState<'ALL' | NewsCategory>('ALL');
  const [search, setSearch] = useState('');

  const articles = useMemo(() => feed?.articles || [], [feed]);

  const countsByCategory = useMemo(() => {
    const map = new Map<string, number>();
    map.set('ALL', articles.length);
    for (const a of articles) {
      map.set(a.category, (map.get(a.category) || 0) + 1);
    }
    return map;
  }, [articles]);

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return articles.filter((a) => {
      if (activeCategory !== 'ALL' && a.category !== activeCategory) return false;
      if (q) {
        const hitHeadline = a.headline.toUpperCase().includes(q);
        const hitSource = a.source.toUpperCase().includes(q);
        const hitSym = a.relevantSymbols.some((s) => s.includes(q));
        const hitSec = (a.relevantSector || '').toUpperCase().includes(q);
        if (!hitHeadline && !hitSource && !hitSym && !hitSec) return false;
      }
      return true;
    });
  }, [articles, activeCategory, search]);

  return (
    <Card
      title="Indian Market News & Events (Verified RSS Only)"
      subtitle={
        feed && feed.available
          ? `Provider: ${feed.provider} · ${feed.sourcesSucceeded}/${feed.sourcesChecked} official feeds live · Updated ${formatIstTimestamp(
              feed.lastUpdated
            )}`
          : 'Aggregates real RBI, Economic Times & Livemint RSS feeds via your Backend API or Cloudflare Worker. Never fabricates news.'
      }
      headerRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <StatusBadge
            label={feed?.available ? `${articles.length} VERIFIED ARTICLES` : 'NO LIVE RSS CONNECTED'}
            tone={feed?.available ? 'positive' : 'neutral'}
          />
          <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Horizontally Scrollable News Categories */}
        <div className="news-cat-scroll" role="tablist" aria-label="News Categories">
          {NEWS_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.id}
              className={`filter-pill ${activeCategory === cat.id ? 'active' : ''}`}
              style={{ flexShrink: 0 }}
              onClick={() => setActiveCategory(cat.id)}
            >
              {cat.label}
              <span className="mono" style={{ marginLeft: 5, opacity: 0.85 }}>
                ({countsByCategory.get(cat.id) || 0})
              </span>
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="search-input-wrap" style={{ maxWidth: 360 }}>
          <Search size={14} className="search-icon" />
          <input
            className="input search-input"
            type="search"
            placeholder="Filter headlines by stock, sector, RBI, or keyword..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <LoadingState lines={5} label="Fetching verified RSS headlines" />
        ) : !feed || !feed.available ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <EmptyState
              icon={<Newspaper size={28} />}
              title="Verified News Feed Not Connected"
              description={
                feed?.errors?.[0] ||
                'Start your Node.js backend (`npm run dev:backend`) or configure your Cloudflare Worker URL (`worker/option-chain-worker.js`) in Settings to stream real RBI, Livemint, and Economic Times RSS headlines. This application never fabricates news.'
              }
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
              {OFFICIAL_FALLBACK_LINKS.map((item) => (
                <a
                  key={item.url}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  {item.label} <ExternalLink size={12} />
                </a>
              ))}
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No Headlines in This Category"
            description="No verified articles matched the selected category or search query right now."
          />
        ) : (
          <div className="news-list">
            {filtered.map((art) => (
              <article key={art.id} className="news-card">
                <div className="news-card-meta">
                  <StatusBadge label={art.category.replace('_', ' ')} tone="info" />
                  <strong style={{ fontSize: 11.5 }}>{art.source}</strong>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {formatIstTimestamp(art.publishedAt)}
                  </span>
                </div>

                <a
                  href={art.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="news-headline-link"
                >
                  {art.headline}
                  <ExternalLink size={13} style={{ flexShrink: 0, marginLeft: 5, opacity: 0.7 }} />
                </a>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {art.relevantSector ? (
                    <span className="mini-tag">{art.relevantSector}</span>
                  ) : null}
                  {art.relevantSymbols.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      className="saved-scan-load mono"
                      style={{
                        fontSize: 11,
                        padding: '1px 6px',
                        border: '1px solid var(--border-strong)',
                        borderRadius: 4,
                        background: 'var(--bg-surface)',
                      }}
                      onClick={() => onSelectStock(sym)}
                      title={`Open ${sym} in Stock Analysis`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
};
