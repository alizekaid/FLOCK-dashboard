import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { ForceGraph2D } from 'react-force-graph';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, BarChart, Bar, ScatterChart, Scatter, Cell } from 'recharts';
import { Activity, Network, List, Shield } from 'lucide-react';

const API_BASE = '/api';

const Dashboard = () => {
  const [tab, setTab] = useState('topology');
  const [topology, setTopology] = useState({ nodes: [], links: [] });
  const [metrics, setMetrics] = useState([]);
  const [trainingMetrics, setTrainingMetrics] = useState([]);
  const [logs, setLogs] = useState([]);
  const [metricsSlide, setMetricsSlide] = useState(0);
  const metricClientIds = getMetricClientIds(metrics);
  const bandwidthHistory = buildClientMetricHistory(metrics, metricClientIds, stats => parseMetricNumber(stats?.bw_mbps));
  const latencyHistory = buildClientMetricHistory(metrics, metricClientIds, stats => parseMetricNumber(stats?.latency_ms));
  const latestRound = metrics[metrics.length - 1] || {};
  const dataQualityRows = metricClientIds.map(clientId => buildClientDataQualityRow(clientId, getClientStats(latestRound, clientId)));

  useEffect(() => {
    const fetchData = async () => {
      try {
        const topRes = await axios.get(`${API_BASE}/topology`);
        const processedNodes = [
          ...topRes.data.switches.map(s => ({ id: s.name, type: 'switch', val: 10 })),
          ...topRes.data.hosts.map(h => ({ id: h.name, type: 'host', role: isServerNode(h.name) ? 'server' : 'client', val: isServerNode(h.name) ? 7 : 5 }))
        ];
        const processedLinks = topRes.data.links.map(l => ({ source: l.src, target: l.dst, bw: l.bw }));
        setTopology({ nodes: processedNodes, links: processedLinks });

        const metRes = await axios.get(`${API_BASE}/metrics`);
        setMetrics(metRes.data);

        const trainRes = await axios.get(`${API_BASE}/training-metrics`);
        setTrainingMetrics(trainRes.data);

        const logRes = await axios.get(`${API_BASE}/logs`);
        setLogs(logRes.data.logs);
      } catch (err) {
        console.error("Fetch error:", err);
      }
    };

    fetchData();
    const interval = setInterval(fetchData, 5000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-white font-sans selection:bg-purple-500/30">
      {/* Sidebar */}
      <nav className="fixed left-0 top-0 h-full w-20 bg-[#12121e] border-r border-white/5 flex flex-col items-center py-8 gap-8 z-50">
        <div className="w-12 h-12 bg-gradient-to-br from-purple-600 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-purple-500/20">
          <Shield size={28} />
        </div>
        <div className="flex flex-col gap-4 mt-8">
          <NavIcon icon={<Network />} active={tab === 'topology'} onClick={() => setTab('topology')} />
          <NavIcon icon={<Activity />} active={tab === 'metrics'} onClick={() => setTab('metrics')} />
          <NavIcon icon={<List />} active={tab === 'logs'} onClick={() => setTab('logs')} />
        </div>
      </nav>

      {/* Main Content */}
      <main className="pl-20 p-8">
        <header className="mb-8 flex justify-between items-end">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-white to-gray-400 bg-clip-text text-transparent">Fleet Dashboard</h1>
            <p className="text-gray-500 mt-1">Real-time situational awareness for Federated Learning</p>
          </div>
          <div className="flex gap-4">
            <StatCard label="Total Nodes" value={topology.nodes.length} color="blue" />
            <StatCard label="Total Links" value={topology.links.length} color="cyan" />
            <StatCard label="Active Clients" value={Object.keys(metrics[metrics.length-1] || {}).length} color="purple" />
          </div>
        </header>

        <section className="bg-[#12121e] border border-white/5 rounded-3xl p-6 min-h-[600px] shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-purple-600 to-blue-600 opacity-50" />
          
          {tab === 'topology' && (
            <div className="h-[720px]">
              <ForceGraph2D
                graphData={topology}
                nodeAutoColorBy="type"
                nodeLabel="id"
                linkColor={() => '#444'}
                linkWidth={l => l.bw / 20}
                backgroundColor="#12121e"
                nodeCanvasObject={(node, ctx, globalScale) => {
                  const label = node.id;
                  const fontSize = 12/globalScale;
                  ctx.font = `${fontSize}px Inter`;
                  const textWidth = ctx.measureText(label).width;
                  const bckgDimensions = [textWidth, fontSize].map(n => n + fontSize * 0.2); 

                  ctx.fillStyle = node.type === 'switch' ? '#7c3aed' : (node.role === 'server' ? '#e11d48' : '#2563eb');
                  ctx.beginPath(); ctx.arc(node.x, node.y, 5, 0, 2 * Math.PI, false); ctx.fill();

                  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
                  ctx.fillText(label, node.x - textWidth / 2, node.y + 12);
                }}
              />
            </div>
          )}

          {tab === 'metrics' && (
            <div className="space-y-8">
              <div className="flex items-center justify-between">
                <div className="inline-flex bg-black/20 border border-white/5 rounded-2xl p-1">
                  <button onClick={() => setMetricsSlide(0)} className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${metricsSlide === 0 ? 'bg-purple-600/20 text-purple-300' : 'text-gray-500'}`}>Learning</button>
                  <button onClick={() => setMetricsSlide(1)} className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${metricsSlide === 1 ? 'bg-purple-600/20 text-purple-300' : 'text-gray-500'}`}>Network</button>
                  <button onClick={() => setMetricsSlide(2)} className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${metricsSlide === 2 ? 'bg-purple-600/20 text-purple-300' : 'text-gray-500'}`}>Data</button>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => setMetricsSlide((metricsSlide + 1) % 3)} className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 transition-colors">›</button>
                </div>
              </div>
              <div className="overflow-hidden">
                <div className="flex transition-transform duration-500 ease-in-out" style={{ transform: `translateX(-${metricsSlide * 100}%)` }}>
                  <section className="min-w-full">
	                    <div className="grid grid-cols-2 gap-8 h-[400px]">
                      <ChartBox title="Validation Loss">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={trainingMetrics}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                            <XAxis dataKey="round" stroke="#666" />
                            <YAxis stroke="#666" />
                            <Tooltip content={<LearningMetricTooltip valueLabel="Loss" valueFormatter={formatNumber} />} />
                            <Line type="monotone" dataKey="loss" stroke="#ef4444" strokeWidth={3} dot={{ r: 4 }} />
                          </LineChart>
                        </ResponsiveContainer>
                      </ChartBox>
                      <ChartBox title="Validation Accuracy">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={trainingMetrics}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                            <XAxis dataKey="round" stroke="#666" />
                            <YAxis stroke="#666" />
                            <Tooltip content={<LearningMetricTooltip valueLabel="Accuracy" valueFormatter={formatPercent} />} />
                            <Line type="monotone" dataKey="accuracy" stroke="#22c55e" strokeWidth={3} dot={{ r: 4 }} />
                          </LineChart>
                        </ResponsiveContainer>
	                      </ChartBox>
	                    </div>
                      <LearningSnapshot trainingMetrics={trainingMetrics} />
	                  </section>
	                  <section className="min-w-full">
                    <div className="grid grid-cols-2 gap-8 h-[400px]">
                      <ChartBox title="Client-Link Bandwidth">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={bandwidthHistory}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                            <XAxis dataKey="round" stroke="#666" />
                            <YAxis stroke="#666" />
                            <Tooltip contentStyle={{ backgroundColor: '#12121e', borderColor: '#333' }} />
                            <Legend />
                            {metricClientIds.map((clientId, index) => (
                              <Line key={clientId} type="monotone" dataKey={clientId} stroke={clientColor(index)} strokeWidth={2} dot={{ r: 2 }} />
                            ))}
                          </LineChart>
                        </ResponsiveContainer>
                      </ChartBox>
                      <ChartBox title="Client-Link Latency">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={latencyHistory}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                            <XAxis dataKey="round" stroke="#666" />
                            <YAxis stroke="#666" />
                            <Tooltip contentStyle={{ backgroundColor: '#12121e', borderColor: '#333' }} />
                            <Legend />
                            {metricClientIds.map((clientId, index) => (
                              <Line key={clientId} type="monotone" dataKey={clientId} stroke={clientColor(index)} strokeWidth={2} dot={{ r: 2 }} />
                            ))}
                          </LineChart>
                        </ResponsiveContainer>
	                      </ChartBox>
	                    </div>
                      <NetworkSnapshot clientIds={metricClientIds} latestRound={latestRound} />
	                  </section>
	                  <section className="min-w-full">
                    <div className="grid grid-cols-2 gap-8 h-[400px]">
                      <ChartBox title="Client Data Quality Score">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={dataQualityRows}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                            <XAxis dataKey="label" stroke="#666" />
                            <YAxis stroke="#666" tickFormatter={(value) => `${Number(value) * 100}%`} domain={[0, 1]} />
                            <Tooltip contentStyle={{ backgroundColor: '#12121e', borderColor: '#333' }} formatter={(value) => formatPercent(value)} />
                            <Bar dataKey="qualityScore" name="Data Quality">
                              {dataQualityRows.map((row) => (
                                <Cell key={row.id} fill={row.selected ? '#f59e0b' : dataQualityColor(row.qualityScore)} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </ChartBox>
                      <ChartBox title="Shannon Entropy vs Data Count">
                        <ResponsiveContainer width="100%" height="100%">
                          <ScatterChart>
                            <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                            <XAxis type="number" dataKey="itemCount" name="Data Count" stroke="#666" />
                            <YAxis type="number" dataKey="entropy" name="Entropy" stroke="#666" />
                            <Tooltip
                              cursor={{ strokeDasharray: '3 3' }}
                              contentStyle={{ backgroundColor: '#12121e', borderColor: '#333' }}
                              formatter={(value, name) => [formatNumber(value), name === 'itemCount' ? 'Data Count' : 'Entropy']}
                            />
                            <Scatter name="Clients" data={dataQualityRows}>
                              {dataQualityRows.map((row) => (
                                <Cell key={row.id} fill={row.selected ? '#f59e0b' : dataQualityColor(row.qualityScore)} />
                              ))}
                            </Scatter>
                          </ScatterChart>
                        </ResponsiveContainer>
	                      </ChartBox>
	                    </div>
                      <DataQualitySnapshot rows={dataQualityRows} />
	                  </section>
                </div>
              </div>
            </div>
          )}

          {tab === 'logs' && (
            <div className="bg-black/40 rounded-xl p-4 font-mono text-sm h-[500px] overflow-y-auto border border-white/5 custom-scrollbar">
              {logs.map((log, i) => (
                <div key={i} className="mb-1 opacity-80 hover:opacity-100 transition-opacity">
                  <span className="text-gray-600 mr-2">[{i}]</span> {log}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

const NavIcon = ({ icon, active, onClick }) => (
  <button 
    onClick={onClick}
    className={`p-3 rounded-xl transition-all duration-300 ${active ? 'bg-purple-600/20 text-purple-400 shadow-[0_0_20px_rgba(124,58,237,0.3)]' : 'text-gray-500 hover:text-white hover:bg-white/5'}`}
  >
    {React.cloneElement(icon, { size: 24 })}
  </button>
);

const LearningMetricTooltip = ({ active, payload, label, valueLabel, valueFormatter }) => {
  if (!active || !payload?.length) return null;

  const point = payload[0];
  const metric = point.payload || {};
  const value = point.value;

  return (
    <div className="bg-[#12121e] border border-white/10 rounded-xl px-4 py-3 shadow-2xl text-xs">
      <div className="font-black text-gray-300 mb-2">Round {label}</div>
      {metric.round_time && (
        <div className="text-gray-400">
          Time: <span className="font-mono text-white">{metric.round_time}</span>
        </div>
      )}
      <div className="text-gray-400">
        {valueLabel}: <span className="font-mono text-white">{valueFormatter(value)}</span>
      </div>
    </div>
  );
};

const LearningSnapshot = ({ trainingMetrics }) => {
  if (!trainingMetrics.length) {
    return <SnapshotBox title="Latest Learning Snapshot"><div className="text-sm text-gray-500">Waiting for training metrics...</div></SnapshotBox>;
  }

  return (
    <SnapshotBox title="Latest Learning Snapshot">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm min-w-[640px]">
          <thead>
            <tr className="text-gray-500 border-b border-white/5">
              <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Round</th>
              <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Duration</th>
              <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Loss</th>
              <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Loss Delta</th>
              <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Accuracy</th>
              <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Accuracy Delta</th>
            </tr>
          </thead>
          <tbody className="text-gray-300">
            {trainingMetrics.map((metric, index) => {
              const previous = trainingMetrics[index - 1] || metric;
              const lossDelta = Number(metric.loss || 0) - Number(previous.loss ?? metric.loss ?? 0);
              const accuracyDelta = Number(metric.accuracy || 0) - Number(previous.accuracy ?? metric.accuracy ?? 0);

              return (
                <tr key={metric.round ?? index} className="border-b border-white/5 hover:bg-white/5 transition-all">
                  <td className="py-3 font-black text-purple-300">Round {metric.round}</td>
                  <td className="py-3 font-mono">{formatNumber(metric.duration_s)} s</td>
                  <td className="py-3 font-mono">{formatNumber(metric.loss)}</td>
                  <td className={`py-3 font-mono ${lossDelta <= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{formatSignedNumber(lossDelta)}</td>
                  <td className="py-3 font-mono">{formatPercent(metric.accuracy)}</td>
                  <td className={`py-3 font-mono ${accuracyDelta >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{formatSignedPercent(accuracyDelta)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SnapshotBox>
  );
};

const NetworkSnapshot = ({ clientIds, latestRound }) => (
  <SnapshotBox title="Latest Client-Link Snapshot">
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm min-w-[620px]">
        <thead>
          <tr className="text-gray-500 border-b border-white/5">
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Client</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">State</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Bandwidth</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Latency</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Score</th>
          </tr>
        </thead>
        <tbody className="text-gray-300">
          {clientIds.map((clientId) => {
            const stats = getClientStats(latestRound, clientId);
            const selected = stats?.selected === true;
            const score = (parseMetricNumber(stats?.norm_bw) + parseMetricNumber(stats?.norm_lat)) / 2;

            return (
              <tr key={clientId} className="border-b border-white/5 hover:bg-white/5 transition-all">
                <td className="py-3 font-black text-purple-300">{clientId.toUpperCase()}</td>
                <td className="py-3">
                  <span className={`px-3 py-1 rounded-full text-[9px] font-black tracking-widest ${selected ? 'bg-amber-500/20 text-amber-400' : 'bg-white/10 text-gray-400'}`}>{selected ? 'SELECTED' : 'SLEEPING'}</span>
                </td>
                <td className="py-3 font-mono">{formatNumber(parseMetricNumber(stats?.bw_mbps))} Mbps</td>
                <td className="py-3 font-mono">{formatNumber(parseMetricNumber(stats?.latency_ms))} ms</td>
                <td className="py-3 font-mono">{formatPercent(score)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </SnapshotBox>
);

const DataQualitySnapshot = ({ rows }) => (
  <SnapshotBox title="Latest Client Data Snapshot">
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm min-w-[780px]">
        <thead>
          <tr className="text-gray-500 border-b border-white/5">
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Client</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">State</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Quality</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Data Quality</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Entropy</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Entropy Score</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Data Count</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Volume Score</th>
            <th className="pb-3 font-black uppercase text-[10px] tracking-widest">Classes</th>
          </tr>
        </thead>
        <tbody className="text-gray-300">
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-white/5 hover:bg-white/5 transition-all">
              <td className="py-3 font-black text-purple-300">{row.id.toUpperCase()}</td>
              <td className="py-3">
                <span className={`px-3 py-1 rounded-full text-[9px] font-black tracking-widest ${row.selected ? 'bg-amber-500/20 text-amber-400' : 'bg-white/10 text-gray-400'}`}>{row.selected ? 'SELECTED' : 'SLEEPING'}</span>
              </td>
              <td className="py-3">
                <span className={`px-3 py-1 rounded-full text-[9px] font-black tracking-widest ${dataQualityBadgeClass(row.qualityScore)}`}>{dataQualityLabel(row.qualityScore)}</span>
              </td>
              <td className="py-3 font-mono">{formatPercent(row.qualityScore)}</td>
              <td className="py-3 font-mono">{formatNumber(row.entropy)}</td>
              <td className="py-3 font-mono">{formatPercent(row.entropyScore)}</td>
              <td className="py-3 font-mono">{formatNumber(row.itemCount)}</td>
              <td className="py-3 font-mono">{formatPercent(row.volumeScore)}</td>
              <td className="py-3 font-mono">{row.classes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </SnapshotBox>
);

const SnapshotBox = ({ title, children }) => (
  <div className="bg-black/20 rounded-2xl p-4 border border-white/5 mt-6">
    <h3 className="text-sm font-semibold text-gray-400 mb-4 uppercase tracking-tighter">{title}</h3>
    {children}
  </div>
);

const getMetricClientIds = (metrics: any[]) => {
  const ids = new Set<string>();
  metrics.forEach((round) => {
    Object.entries(round || {}).forEach(([id, stats]) => {
      ids.add(normalizeClientNodeId((stats as any)?.client_name || id));
    });
  });
  return [...ids].sort((a, b) => {
    const aNum = Number(String(a).match(/\d+/)?.[0] || 0);
    const bNum = Number(String(b).match(/\d+/)?.[0] || 0);
    return aNum - bNum || String(a).localeCompare(String(b));
  });
};

const buildClientMetricHistory = (metrics: any[], clientIds: string[], valueGetter: (stats: any) => number) => (
  metrics.map((round, index) => {
    const row: Record<string, number> = { round: index + 1 };
    clientIds.forEach((clientId) => {
      row[clientId] = valueGetter(getClientStats(round, clientId));
    });
    return row;
  })
);

const getClientStats = (round: any, clientId: string) => (
  round?.[clientId] || round?.[`client_${String(clientId).replace('c', '')}`] || {}
);

const buildClientDataQualityRow = (clientId: string, stats: any) => {
  const distribution = parseIidDistribution(stats?.iid_distribution);
  const classes = Object.keys(distribution).length;
  const countFromDistribution = Object.values(distribution).reduce((sum, value) => sum + Number(value || 0), 0);
  const itemCount = parseMetricNumber(stats?.item_count) || countFromDistribution;
  const entropy = parseMetricNumber(stats?.iid_score_raw) || calculateShannonEntropy(distribution);
  const entropyScore = getOptionalMetricNumber(stats?.norm_iid);
  const volumeScore = getOptionalMetricNumber(stats?.norm_vol);
  const qualityScore = getOptionalMetricNumber(stats?.norm_dq) ?? averageDefined([entropyScore, volumeScore]) ?? 0;

  return {
    id: clientId,
    label: clientId.toUpperCase(),
    selected: stats?.selected === true,
    qualityScore,
    entropy,
    entropyScore: entropyScore ?? 0,
    itemCount,
    volumeScore: volumeScore ?? 0,
    classes,
  };
};

const parseIidDistribution = (value: unknown) => {
  if (!value) return {};
  if (typeof value === 'object') return value as Record<string, number>;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const calculateShannonEntropy = (distribution: Record<string, unknown>) => {
  const counts = Object.values(distribution).map(value => Number(value || 0)).filter(value => value > 0);
  const total = counts.reduce((sum, value) => sum + value, 0);
  if (!total) return 0;
  return counts.reduce((entropy, count) => {
    const probability = count / total;
    return entropy - probability * Math.log(probability);
  }, 0);
};

const getOptionalMetricNumber = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = parseMetricNumber(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const averageDefined = (values: Array<number | null>) => {
  const defined = values.filter((value): value is number => Number.isFinite(value));
  return defined.length ? defined.reduce((sum, value) => sum + value, 0) / defined.length : null;
};

const normalizeClientNodeId = (id: string) => {
  const match = String(id).match(/^client_(\d+)$/);
  return match ? `c${match[1]}` : String(id);
};

const isServerNode = (id: string) => /^h\d*/.test(String(id || ''));

const parseMetricNumber = (value: unknown) => {
  const parsed = Number(String(value ?? 0).replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatNumber = (value: unknown) => (
  Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 1 })
);

const formatSignedNumber = (value: unknown) => {
  const number = Number(value || 0);
  const sign = number > 0 ? '+' : '';
  return `${sign}${number.toLocaleString(undefined, { maximumFractionDigits: 3 })}`;
};

const formatPercent = (value: unknown) => (
  `${(Number(value || 0) * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`
);

const formatSignedPercent = (value: unknown) => {
  const number = Number(value || 0) * 100;
  const sign = number > 0 ? '+' : '';
  return `${sign}${number.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
};

const clientColor = (index: number) => {
  const colors = ['#6366f1', '#14b8a6', '#f59e0b', '#ef4444', '#8b5cf6', '#22c55e', '#06b6d4', '#f97316'];
  return colors[index % colors.length];
};

const dataQualityColor = (score: number) => {
  if (score >= 0.7) return '#22c55e';
  if (score >= 0.4) return '#f59e0b';
  return '#ef4444';
};

const dataQualityLabel = (score: number) => {
  if (score >= 0.7) return 'HIGH';
  if (score >= 0.4) return 'MEDIUM';
  return 'LOW';
};

const dataQualityBadgeClass = (score: number) => {
  if (score >= 0.7) return 'bg-emerald-500/20 text-emerald-400';
  if (score >= 0.4) return 'bg-amber-500/20 text-amber-400';
  return 'bg-red-500/20 text-red-400';
};

const statColors = {
  blue: 'text-blue-400',
  cyan: 'text-cyan-400',
  purple: 'text-purple-400',
};

const StatCard = ({ label, value, color }) => (
  <div className="bg-[#12121e] border border-white/5 rounded-2xl px-6 py-3 min-w-[140px]">
    <div className="text-xs text-gray-500 uppercase tracking-wider font-semibold">{label}</div>
    <div className={`text-2xl font-bold ${statColors[color] || 'text-gray-300'}`}>{value}</div>
  </div>
);

const ChartBox = ({ title, children }) => (
  <div className="bg-black/20 rounded-2xl p-4 border border-white/5 flex flex-col">
    <h3 className="text-sm font-semibold text-gray-400 mb-4 uppercase tracking-tighter">{title}</h3>
    <div className="flex-grow">{children}</div>
  </div>
);

export default Dashboard;
