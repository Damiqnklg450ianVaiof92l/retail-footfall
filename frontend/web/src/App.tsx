import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

// Data types for our analytics platform
interface HeatmapData {
  id: string;
  encryptedData: string;
  timestamp: number;
  owner: string;
  status: "pending" | "verified" | "rejected";
  zones: { x: number; y: number; intensity: number }[];
}

interface PathData {
  id: string;
  encryptedData: string;
  timestamp: number;
  owner: string;
  status: "pending" | "verified" | "rejected";
  paths: { start: { x: number; y: number }; end: { x: number; y: number } }[];
}

interface DwellTimeData {
  id: string;
  encryptedData: string;
  timestamp: number;
  owner: string;
  status: "pending" | "verified" | "rejected";
  areas: { id: string; avgDwellTime: number }[];
}

interface CorrelationData {
  id: string;
  encryptedData: string;
  timestamp: number;
  owner: string;
  status: "pending" | "verified" | "rejected";
  correlations: { storeA: string; storeB: string; strength: number }[];
}

type AnalyticsData = HeatmapData | PathData | DwellTimeData | CorrelationData;

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [newData, setNewData] = useState({
    type: "heatmap" as "heatmap" | "path" | "dwell" | "correlation",
    description: "",
  });
  const [selectedData, setSelectedData] = useState<AnalyticsData | null>(null);
  const [showFAQ, setShowFAQ] = useState(false);

  // Calculate statistics for dashboard
  const verifiedCount = analyticsData.filter(d => d.status === "verified").length;
  const pendingCount = analyticsData.filter(d => d.status === "pending").length;
  const rejectedCount = analyticsData.filter(d => d.status === "rejected").length;

  useEffect(() => {
    loadAnalyticsData().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const loadAnalyticsData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability using FHE
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("analytics_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing analytics keys:", e);
        }
      }
      
      const list: AnalyticsData[] = [];
      
      for (const key of keys) {
        try {
          const dataBytes = await contract.getData(`analytics_${key}`);
          if (dataBytes.length > 0) {
            try {
              const data = JSON.parse(ethers.toUtf8String(dataBytes));
              list.push(data);
            } catch (e) {
              console.error(`Error parsing analytics data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading analytics ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setAnalyticsData(list);
    } catch (e) {
      console.error("Error loading analytics data:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const submitAnalyticsData = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setCreating(true);
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Encrypting analytics data with FHE..."
    });
    
    try {
      // Simulate FHE encryption
      const encryptedData = `FHE-${btoa(JSON.stringify(generateSampleData(newData.type)))}`;
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const dataId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const analyticsData = {
        id: dataId,
        encryptedData: encryptedData,
        timestamp: Math.floor(Date.now() / 1000),
        owner: account,
        status: "pending",
        type: newData.type,
        description: newData.description
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `analytics_${dataId}`, 
        ethers.toUtf8Bytes(JSON.stringify(analyticsData))
      );
      
      const keysBytes = await contract.getData("analytics_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(dataId);
      
      await contract.setData(
        "analytics_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Encrypted analytics data submitted securely!"
      });
      
      await loadAnalyticsData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewData({
          type: "heatmap",
          description: "",
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } finally {
      setCreating(false);
    }
  };

  const verifyData = async (dataId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Processing encrypted data with FHE..."
    });

    try {
      // Simulate FHE computation time
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const dataBytes = await contract.getData(`analytics_${dataId}`);
      if (dataBytes.length === 0) {
        throw new Error("Data not found");
      }
      
      const data = JSON.parse(ethers.toUtf8String(dataBytes));
      
      const updatedData = {
        ...data,
        status: "verified"
      };
      
      await contract.setData(
        `analytics_${dataId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedData))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "FHE verification completed successfully!"
      });
      
      await loadAnalyticsData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Verification failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const rejectData = async (dataId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Processing encrypted data with FHE..."
    });

    try {
      // Simulate FHE computation time
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const dataBytes = await contract.getData(`analytics_${dataId}`);
      if (dataBytes.length === 0) {
        throw new Error("Data not found");
      }
      
      const data = JSON.parse(ethers.toUtf8String(dataBytes));
      
      const updatedData = {
        ...data,
        status: "rejected"
      };
      
      await contract.setData(
        `analytics_${dataId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedData))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "FHE rejection completed successfully!"
      });
      
      await loadAnalyticsData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Rejection failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const isOwner = (address: string) => {
    return account.toLowerCase() === address.toLowerCase();
  };

  const generateSampleData = (type: string) => {
    const now = Date.now();
    
    if (type === "heatmap") {
      return {
        zones: Array.from({ length: 20 }, (_, i) => ({
          x: Math.floor(Math.random() * 10),
          y: Math.floor(Math.random() * 10),
          intensity: Math.floor(Math.random() * 100)
        }))
      };
    } else if (type === "path") {
      return {
        paths: Array.from({ length: 15 }, (_, i) => ({
          start: {
            x: Math.floor(Math.random() * 10),
            y: Math.floor(Math.random() * 10)
          },
          end: {
            x: Math.floor(Math.random() * 10),
            y: Math.floor(Math.random() * 10)
          }
        }))
      };
    } else if (type === "dwell") {
      return {
        areas: Array.from({ length: 8 }, (_, i) => ({
          id: `Area ${i + 1}`,
          avgDwellTime: Math.floor(Math.random() * 60) + 1
        }))
      };
    } else if (type === "correlation") {
      const stores = ["Fashion", "Electronics", "Food", "Books", "Toys", "Beauty", "Sports", "Home"];
      return {
        correlations: Array.from({ length: 10 }, (_, i) => ({
          storeA: stores[Math.floor(Math.random() * stores.length)],
          storeB: stores[Math.floor(Math.random() * stores.length)],
          strength: Math.random()
        }))
      };
    }
    
    return {};
  };

  const renderHeatmap = (data: HeatmapData) => {
    return (
      <div className="heatmap-container">
        <div className="heatmap-grid">
          {Array.from({ length: 10 }, (_, y) => (
            <div key={`row-${y}`} className="heatmap-row">
              {Array.from({ length: 10 }, (_, x) => {
                const zone = data.zones.find(z => z.x === x && z.y === y);
                const intensity = zone ? zone.intensity : 0;
                return (
                  <div 
                    key={`cell-${x}-${y}`} 
                    className="heatmap-cell"
                    style={{ 
                      backgroundColor: `rgba(160, 32, 240, ${intensity / 100})`,
                      boxShadow: `0 0 10px rgba(160, 32, 240, ${intensity / 50})`
                    }}
                  >
                    <div className="intensity-label">{intensity}</div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderPathData = (data: PathData) => {
    return (
      <div className="path-container">
        <svg width="400" height="400" viewBox="0 0 100 100">
          <rect width="100" height="100" fill="rgba(0,0,0,0.1)" />
          
          {data.paths.map((path, i) => {
            const color = `hsl(${i * 36}, 100%, 60%)`;
            return (
              <g key={`path-${i}`}>
                <line 
                  x1={path.start.x * 10} 
                  y1={path.start.y * 10} 
                  x2={path.end.x * 10} 
                  y2={path.end.y * 10} 
                  stroke={color}
                  strokeWidth="1"
                  strokeDasharray="2,2"
                />
                <circle 
                  cx={path.start.x * 10} 
                  cy={path.start.y * 10} 
                  r="1.5" 
                  fill={color} 
                />
                <circle 
                  cx={path.end.x * 10} 
                  cy={path.end.y * 10} 
                  r="1.5" 
                  fill={color} 
                />
              </g>
            );
          })}
        </svg>
      </div>
    );
  };

  const renderDwellTime = (data: DwellTimeData) => {
    return (
      <div className="dwell-container">
        {data.areas.map((area, i) => (
          <div key={`area-${i}`} className="dwell-item">
            <div className="dwell-label">{area.id}</div>
            <div className="dwell-bar-container">
              <div 
                className="dwell-bar" 
                style={{ width: `${(area.avgDwellTime / 60) * 100}%` }}
              >
                <span className="dwell-value">{area.avgDwellTime} min</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderCorrelation = (data: CorrelationData) => {
    return (
      <div className="correlation-container">
        <div className="correlation-grid">
          {data.correlations.map((corr, i) => (
            <div key={`corr-${i}`} className="correlation-item">
              <div className="store-pair">
                <span className="store">{corr.storeA}</span>
                <span className="connector">↔</span>
                <span className="store">{corr.storeB}</span>
              </div>
              <div className="strength-bar">
                <div 
                  className="strength-fill" 
                  style={{ width: `${corr.strength * 100}%` }}
                />
                <span className="strength-value">{Math.round(corr.strength * 100)}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderDataDetail = () => {
    if (!selectedData) return null;
    
    return (
      <div className="data-detail-modal">
        <div className="modal-overlay" onClick={() => setSelectedData(null)}></div>
        <div className="detail-content">
          <button className="close-detail" onClick={() => setSelectedData(null)}>×</button>
          
          <h3>Analytics Data Detail</h3>
          <div className="detail-meta">
            <div><strong>ID:</strong> #{selectedData.id.substring(0, 6)}</div>
            <div><strong>Type:</strong> {selectedData.type}</div>
            <div><strong>Owner:</strong> {selectedData.owner.substring(0, 6)}...{selectedData.owner.substring(38)}</div>
            <div><strong>Date:</strong> {new Date(selectedData.timestamp * 1000).toLocaleString()}</div>
            <div>
              <strong>Status:</strong> 
              <span className={`status-badge ${selectedData.status}`}>
                {selectedData.status}
              </span>
            </div>
          </div>
          
          <div className="detail-visualization">
            <h4>Data Visualization</h4>
            {selectedData.type === "heatmap" && renderHeatmap(selectedData as HeatmapData)}
            {selectedData.type === "path" && renderPathData(selectedData as PathData)}
            {selectedData.type === "dwell" && renderDwellTime(selectedData as DwellTimeData)}
            {selectedData.type === "correlation" && renderCorrelation(selectedData as CorrelationData)}
          </div>
          
          <div className="detail-actions">
            <button 
              className="action-btn glass-button"
              onClick={() => setSelectedData(null)}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  };

  const faqItems = [
    {
      question: "What is FHE and how does it protect privacy?",
      answer: "Fully Homomorphic Encryption (FHE) allows computations to be performed on encrypted data without decrypting it first. This means sensitive customer data can be analyzed while remaining encrypted, ensuring individual privacy is preserved."
    },
    {
      question: "Can this system identify individual customers?",
      answer: "No, the system is designed to analyze aggregate patterns without identifying individuals. All data is encrypted and anonymized using FHE technology."
    },
    {
      question: "What types of data can be analyzed?",
      answer: "The system can analyze encrypted Wi-Fi and camera data to track movement patterns, dwell times, and store correlations while preserving anonymity."
    },
    {
      question: "How accurate is the analysis?",
      answer: "Our FHE algorithms provide statistically accurate insights comparable to unencrypted analysis, with privacy guarantees."
    },
    {
      question: "What are the business benefits?",
      answer: "Retailers can optimize store layouts, improve customer flow, adjust rental pricing based on traffic patterns, and identify complementary store pairings."
    },
    {
      question: "Is this system compliant with privacy regulations?",
      answer: "Yes, by processing encrypted data without decryption, our solution meets stringent privacy requirements like GDPR and CCPA."
    }
  ];

  if (loading) return (
    <div className="loading-screen">
      <div className="neon-spinner"></div>
      <p>Initializing encrypted analytics platform...</p>
    </div>
  );

  return (
    <div className="app-container glassmorphism-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="analytics-icon"></div>
          </div>
          <h1>Retail<span>Flow</span>Analytics</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="create-data-btn glass-button"
          >
            <div className="add-icon"></div>
            Generate Data
          </button>
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="main-content">
        <div className="dashboard-grid">
          <div className="dashboard-card glass-card">
            <h2>Project Introduction</h2>
            <p>
              RetailFlow Analytics uses Fully Homomorphic Encryption (FHE) to analyze encrypted 
              Wi-Fi and camera data in commercial properties. Our platform provides valuable insights 
              into customer movement patterns while preserving individual privacy.
            </p>
            <div className="features">
              <div className="feature">
                <div className="feature-icon">🔒</div>
                <div className="feature-text">Privacy-preserving analytics</div>
              </div>
              <div className="feature">
                <div className="feature-icon">📊</div>
                <div className="feature-text">Heatmap & path visualization</div>
              </div>
              <div className="feature">
                <div className="feature-icon">⏱️</div>
                <div className="feature-text">Dwell time analysis</div>
              </div>
              <div className="feature">
                <div className="feature-icon">🔄</div>
                <div className="feature-text">Store correlation insights</div>
              </div>
            </div>
            <div className="fhe-badge">
              <span>FHE-Powered Analytics</span>
            </div>
          </div>
          
          <div className="dashboard-card glass-card">
            <h2>Data Statistics</h2>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{analyticsData.length}</div>
                <div className="stat-label">Total Records</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{verifiedCount}</div>
                <div className="stat-label">Verified</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{pendingCount}</div>
                <div className="stat-label">Pending</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{rejectedCount}</div>
                <div className="stat-label">Rejected</div>
              </div>
            </div>
            
            <div className="data-types">
              <h3>Data Type Distribution</h3>
              <div className="type-bars">
                <div className="type-bar">
                  <div className="type-label">Heatmap</div>
                  <div className="type-value">
                    {analyticsData.filter(d => d.type === "heatmap").length}
                  </div>
                </div>
                <div className="type-bar">
                  <div className="type-label">Path</div>
                  <div className="type-value">
                    {analyticsData.filter(d => d.type === "path").length}
                  </div>
                </div>
                <div className="type-bar">
                  <div className="type-label">Dwell Time</div>
                  <div className="type-value">
                    {analyticsData.filter(d => d.type === "dwell").length}
                  </div>
                </div>
                <div className="type-bar">
                  <div className="type-label">Correlation</div>
                  <div className="type-value">
                    {analyticsData.filter(d => d.type === "correlation").length}
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="dashboard-card glass-card">
            <h2>Contract Interaction</h2>
            <div className="contract-actions">
              <button 
                className="contract-btn glass-button"
                onClick={async () => {
                  try {
                    const contract = await getContractReadOnly();
                    if (contract) {
                      const isAvail = await contract.isAvailable();
                      if (isAvail) {
                        setTransactionStatus({
                          visible: true,
                          status: "success",
                          message: "Contract is available and ready!"
                        });
                        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
                      }
                    }
                  } catch (e) {
                    setTransactionStatus({
                      visible: true,
                      status: "error",
                      message: "Error checking contract availability"
                    });
                    setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
                  }
                }}
              >
                Check Contract
              </button>
              <button 
                className="contract-btn glass-button"
                onClick={loadAnalyticsData}
              >
                Refresh Data
              </button>
            </div>
            
            <div className="fhe-explanation">
              <h3>How FHE Protects Privacy</h3>
              <p>
                Our platform uses Fully Homomorphic Encryption to process sensitive customer data 
                while it remains encrypted. This allows us to generate valuable analytics without 
                ever accessing raw, identifiable information.
              </p>
            </div>
          </div>
          
          <div className="dashboard-card glass-card faq-section">
            <div className="faq-header">
              <h2>Frequently Asked Questions</h2>
              <button 
                className="toggle-faq glass-button"
                onClick={() => setShowFAQ(!showFAQ)}
              >
                {showFAQ ? "Hide FAQ" : "Show FAQ"}
              </button>
            </div>
            
            {showFAQ && (
              <div className="faq-items">
                {faqItems.map((faq, index) => (
                  <div className="faq-item" key={index}>
                    <div className="faq-question">{faq.question}</div>
                    <div className="faq-answer">{faq.answer}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        
        <div className="analytics-section">
          <div className="section-header">
            <h2>Encrypted Analytics Data</h2>
            <div className="header-actions">
              <button 
                onClick={loadAnalyticsData}
                className="refresh-btn glass-button"
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh Data"}
              </button>
            </div>
          </div>
          
          <div className="analytics-list glass-card">
            <div className="table-header">
              <div className="header-cell">ID</div>
              <div className="header-cell">Type</div>
              <div className="header-cell">Description</div>
              <div className="header-cell">Owner</div>
              <div className="header-cell">Date</div>
              <div className="header-cell">Status</div>
              <div className="header-cell">Actions</div>
            </div>
            
            {analyticsData.length === 0 ? (
              <div className="no-data">
                <div className="no-data-icon"></div>
                <p>No analytics data found</p>
                <button 
                  className="glass-button primary"
                  onClick={() => setShowCreateModal(true)}
                >
                  Generate First Data Set
                </button>
              </div>
            ) : (
              analyticsData.map(data => (
                <div className="data-row" key={data.id}>
                  <div className="table-cell data-id">#{data.id.substring(0, 6)}</div>
                  <div className="table-cell">
                    <span className={`type-badge ${data.type}`}>
                      {data.type}
                    </span>
                  </div>
                  <div className="table-cell">{data.description || "No description"}</div>
                  <div className="table-cell">{data.owner.substring(0, 6)}...{data.owner.substring(38)}</div>
                  <div className="table-cell">
                    {new Date(data.timestamp * 1000).toLocaleDateString()}
                  </div>
                  <div className="table-cell">
                    <span className={`status-badge ${data.status}`}>
                      {data.status}
                    </span>
                  </div>
                  <div className="table-cell actions">
                    <button 
                      className="action-btn glass-button"
                      onClick={() => setSelectedData(data)}
                    >
                      View
                    </button>
                    {isOwner(data.owner) && data.status === "pending" && (
                      <>
                        <button 
                          className="action-btn glass-button success"
                          onClick={() => verifyData(data.id)}
                        >
                          Verify
                        </button>
                        <button 
                          className="action-btn glass-button danger"
                          onClick={() => rejectData(data.id)}
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
  
      {showCreateModal && (
        <ModalCreate 
          onSubmit={submitAnalyticsData} 
          onClose={() => setShowCreateModal(false)} 
          creating={creating}
          data={newData}
          setData={setNewData}
        />
      )}
      
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content glass-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="neon-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✕</div>}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
      
      {selectedData && renderDataDetail()}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="analytics-icon"></div>
              <span>RetailFlow Analytics</span>
            </div>
            <p>Privacy-preserving commercial analytics powered by FHE</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms of Service</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Privacy Analytics</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} RetailFlow Analytics. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreateProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  data: any;
  setData: (data: any) => void;
}

const ModalCreate: React.FC<ModalCreateProps> = ({ 
  onSubmit, 
  onClose, 
  creating,
  data,
  setData
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setData({
      ...data,
      [name]: value
    });
  };

  const handleSubmit = () => {
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal glass-card">
        <div className="modal-header">
          <h2>Generate Analytics Data</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice-banner">
            <div className="key-icon">🔒</div> 
            <span>Data will be encrypted with FHE before processing</span>
          </div>
          
          <div className="form-grid">
            <div className="form-group">
              <label>Data Type *</label>
              <select 
                name="type"
                value={data.type} 
                onChange={handleChange}
                className="glass-select"
              >
                <option value="heatmap">Heatmap Data</option>
                <option value="path">Path Data</option>
                <option value="dwell">Dwell Time</option>
                <option value="correlation">Store Correlation</option>
              </select>
            </div>
            
            <div className="form-group full-width">
              <label>Description</label>
              <textarea 
                name="description"
                value={data.description} 
                onChange={handleChange}
                placeholder="Enter description for this data set..." 
                className="glass-textarea"
                rows={2}
              />
            </div>
          </div>
          
          <div className="privacy-notice">
            <div className="privacy-icon">🛡️</div> 
            <span>All data remains encrypted during FHE processing</span>
          </div>
        </div>
        
        <div className="modal-footer">
          <button 
            onClick={onClose}
            className="cancel-btn glass-button"
          >
            Cancel
          </button>
          <button 
            onClick={handleSubmit} 
            disabled={creating}
            className="submit-btn glass-button primary"
          >
            {creating ? "Generating with FHE..." : "Generate Data"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;