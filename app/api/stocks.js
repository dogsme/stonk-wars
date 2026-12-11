export default async function handler(req, res) {
  const r = await fetch("https://api.coinbase.com/v1/tokenized-stocks?page_size=500&include_zero_supply=false");
  const data = await r.json();
  const slim = (data.tokens || []).filter(t => t.nav_price).map(t => ({
    symbol: t.symbol, name: t.name, contract_address: t.contract_address,
    icon_url: t.icon_url, total_supply: t.total_supply, multiplier: t.multiplier,
    nav_price: t.nav_price, nav_price_updated_at: t.nav_price_updated_at,
  }));
  res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=120");
  res.status(200).json({ tokens: slim, fetched_at: new Date().toISOString() });
}
