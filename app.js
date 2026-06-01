// app.js - DishKeeper React 應用主邏輯 (離線優先 PWA)

const { useState, useEffect, useMemo, useRef } = React;

/* ==========================================================================
   1. 資料庫初始化與種子資料 (Database & Seed Data)
   ========================================================================== */
// 初始化 Dexie 本地資料庫
const db = new Dexie('DishKeeperLocalDB');
db.version(2).stores({
  recipes: 'id, userId, title, rating, category, dirty, updatedAt',
  ingredients: 'id, recipeId, name, category',
  steps: 'id, recipeId, [recipeId+stepNumber]',
  mealPlans: 'id, userId, recipeId, planDate, mealType',
  groceryItems: 'id, name, amount, unit, category, checked'
});

// 從全域變數讀取預設產出的 100 道食譜
const SEED_RECIPES = window.SEED_RECIPES || [];

// 初始化資料庫種子 (優化後的 100 道食譜大量寫入演算法)
async function seedDatabase() {
  const count = await db.recipes.count();
  if (count < 10) {
    console.log("Seeding initial 100 recipes to IndexedDB...");
    await db.recipes.clear();
    await db.table('ingredients').clear();
    await db.table('steps').clear();
    await db.mealPlans.clear();
    const recipesToInsert = [];
    const ingredientsToInsert = [];
    const stepsToInsert = [];
    
    for (let recipe of SEED_RECIPES) {
      recipesToInsert.push({
        id: recipe.id,
        userId: recipe.userId,
        title: recipe.title,
        description: recipe.description,
        sourceUrl: recipe.sourceUrl,
        imageUrl: recipe.imageUrl,
        servings: recipe.servings,
        prepTime: recipe.prepTime,
        cookTime: recipe.cookTime,
        rating: recipe.rating,
        category: recipe.category,
        dirty: recipe.dirty,
        updatedAt: recipe.updatedAt
      });
      
      recipe.ingredients.forEach((ing, index) => {
        ingredientsToInsert.push({
          id: `${recipe.id}-ing-${index}`,
          recipeId: recipe.id,
          name: ing.name,
          amount: ing.amount,
          unit: ing.unit,
          category: ing.category
        });
      });
      
      recipe.steps.forEach(step => {
        stepsToInsert.push({
          id: `${recipe.id}-step-${step.stepNumber}`,
          recipeId: recipe.id,
          stepNumber: step.stepNumber,
          instruction: step.instruction,
          duration: step.duration
        });
      });
    }
    
    await db.recipes.bulkAdd(recipesToInsert);
    await db.table('ingredients').bulkAdd(ingredientsToInsert);
    await db.table('steps').bulkAdd(stepsToInsert);
    
    // 初始化一些膳食計畫樣板
    await db.mealPlans.bulkAdd([
      { id: 'plan-1', userId: 'user-default', recipeId: 'recipe-tomato-egg', planDate: '2026-06-01', mealType: 'lunch' },
      { id: 'plan-2', userId: 'user-default', recipeId: 'recipe-basil-pasta', planDate: '2026-06-03', mealType: 'dinner' }
    ]);
  }
}

/* ==========================================================================
   2. 主 React 應用程式 (Main React Application App)
   ========================================================================== */
function App() {
  const [activeTab, setActiveTab] = useState('explore'); // 'explore' | 'plan' | 'grocery'
  const [recipes, setRecipes] = useState([]);
  const [mealPlans, setMealPlans] = useState([]);
  const [groceryItems, setGroceryItems] = useState([]);
  
  // 篩選與搜尋狀態
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('全部');

  // 食譜詳細檢視、編輯、新增狀態
  const [selectedRecipe, setSelectedRecipe] = useState(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // 烹飪模式控制狀態
  const [cookingRecipe, setCookingRecipe] = useState(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [isWakeLockActive, setIsWakeLockActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  
  // 烹飪計時器狀態
  const [timerLeft, setTimerLeft] = useState(null);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const timerIntervalRef = useRef(null);
  const wakeLockRef = useRef(null);
  const recognitionRef = useRef(null);

  // 1. 載入資料庫資料
  const fetchAllData = async () => {
    try {
      await seedDatabase();
      const allRecipes = await db.recipes.toArray();
      const allPlans = await db.mealPlans.toArray();
      const allGrocery = await db.groceryItems.toArray();
      
      // 合併載入食材與步驟到 Recipe 物件中
      const fullRecipes = await Promise.all(allRecipes.map(async r => {
        const ingredients = await db.table('ingredients').where({ recipeId: r.id }).toArray();
        const steps = await db.table('steps').where({ recipeId: r.id }).sortBy('stepNumber');
        return { ...r, ingredients, steps };
      }));

      setRecipes(fullRecipes);
      setMealPlans(allPlans);
      setGroceryItems(allGrocery);
    } catch (err) {
      console.error("Error reading database:", err);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  // 2. 搜尋與分類篩選過濾器
  const filteredRecipes = useMemo(() => {
    return recipes.filter(r => {
      const matchSearch = r.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          r.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchCategory = selectedCategory === '全部' || r.category === selectedCategory;
      return matchSearch && matchCategory;
    });
  }, [recipes, searchQuery, selectedCategory]);

  const categories = useMemo(() => {
    const allCats = recipes.map(r => r.category);
    return ['全部', ...new Set(allCats)];
  }, [recipes]);

  // 3. 週曆計畫表動態關聯食譜
  const daysOfWeek = [
    { key: '2026-06-01', label: '週一' },
    { key: '2026-06-02', label: '週二' },
    { key: '2026-06-03', label: '週三' },
    { key: '2026-06-04', label: '週四' },
    { key: '2026-06-05', label: '週五' },
    { key: '2026-06-06', label: '週六' },
    { key: '2026-06-07', label: '週日' }
  ];

  const handleAddToPlan = async (recipeId, planDate, mealType) => {
    const id = `plan-${Date.now()}`;
    await db.mealPlans.add({
      id,
      userId: 'user-default',
      recipeId,
      planDate,
      mealType
    });
    fetchAllData();
  };

  const handleRemoveFromPlan = async (planId) => {
    await db.mealPlans.delete(planId);
    fetchAllData();
  };

  // 4. 智慧合併採購清單演算法 (The Intelligent Grocery Merge Algorithm)
  // 當計畫表有新增菜色時，系統會自動重新計算食材、統一累加
  const computedMergedGrocery = useMemo(() => {
    const ingredientsMap = {};

    // 遍歷所有已規劃的膳食計畫
    mealPlans.forEach(plan => {
      const recipe = recipes.find(r => r.id === plan.recipeId);
      if (!recipe) return;

      // 份量乘數 (目前均採用食譜預設份量，可供擴展做單獨份量調整)
      const multiplier = 1;

      recipe.ingredients.forEach(ing => {
        const key = `${ing.name}-${ing.unit}`;
        if (!ingredientsMap[key]) {
          ingredientsMap[key] = {
            name: ing.name,
            amount: 0,
            unit: ing.unit || '',
            category: ing.category || '其他',
            checked: false,
            fromRecipes: [recipe.title]
          };
        } else {
          if (!ingredientsMap[key].fromRecipes.includes(recipe.title)) {
            ingredientsMap[key].fromRecipes.push(recipe.title);
          }
        }
        
        // 如果數量是數字，進行加總
        const amountNum = parseFloat(ing.amount);
        if (!isNaN(amountNum)) {
          ingredientsMap[key].amount += amountNum * multiplier;
        } else {
          // 「適量」或「少許」不作加總，只保留
          ingredientsMap[key].amount = ing.amount;
        }
      });
    });

    // 加上使用者手動新增的其他採購品項 (保存在資料庫中)
    const customItems = groceryItems.map(item => ({
      id: item.id,
      name: item.name,
      amount: item.amount,
      unit: item.unit || '',
      category: item.category || '自訂清單',
      checked: item.checked,
      fromRecipes: ['手動新增'],
      isCustom: true
    }));

    // 合併
    const mergedList = Object.values(ingredientsMap).map((item, idx) => ({
      id: `merged-ing-${idx}`,
      ...item
    }));

    return [...mergedList, ...customItems];
  }, [mealPlans, recipes, groceryItems]);

  const groceryAisles = useMemo(() => {
    const aisles = {};
    computedMergedGrocery.forEach(item => {
      const category = item.category || '其他';
      if (!aisles[category]) aisles[category] = [];
      aisles[category].push(item);
    });
    return aisles;
  }, [computedMergedGrocery]);

  const handleAddCustomGrocery = async (itemName) => {
    if (!itemName.trim()) return;
    await db.groceryItems.add({
      id: `custom-g-${Date.now()}`,
      name: itemName,
      amount: 1,
      unit: '件',
      category: '自訂清單',
      checked: false
    });
    fetchAllData();
  };

  const handleToggleGroceryCheck = async (itemId, isCustom, currentChecked) => {
    if (isCustom) {
      await db.groceryItems.update(itemId, { checked: !currentChecked });
      fetchAllData();
    } else {
      // 針對食譜自動生成的品項，可以先儲存在 React 記憶體，本範例也支援在地端模擬勾選
      setGroceryItems(prev => {
        const exists = prev.find(i => i.id === itemId);
        if (exists) {
          return prev.map(i => i.id === itemId ? { ...i, checked: !i.checked } : i);
        } else {
          return [...prev, { id: itemId, checked: true }];
        }
      });
    }
  };

  const handleDeleteGrocery = async (itemId, isCustom) => {
    if (isCustom) {
      await db.groceryItems.delete(itemId);
      fetchAllData();
    }
  };

  // 5. 新增食譜與表單處理 (Create Recipe Builder Modal)
  const handleCreateRecipe = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.target);
    const title = formData.get('title');
    const category = formData.get('category') || '未分類';
    const description = formData.get('description');
    const servings = parseInt(formData.get('servings')) || 2;
    const prepTime = parseInt(formData.get('prepTime')) || 10;
    const cookTime = parseInt(formData.get('cookTime')) || 10;
    const imageUrl = formData.get('imageUrl') || 'https://images.unsplash.com/photo-1495521821757-a1efb6729352?w=600&auto=format&fit=crop&q=80';
    const notes = formData.get('notes');

    const recipeId = `recipe-${Date.now()}`;
    const newRecipe = {
      id: recipeId,
      userId: 'user-default',
      title,
      category,
      description,
      servings,
      prepTime,
      cookTime,
      rating: 5,
      dirty: 1,
      updatedAt: Date.now()
    };

    // 擷取食材表單列
    const ingNames = formData.getAll('ingName[]');
    const ingAmounts = formData.getAll('ingAmount[]');
    const ingUnits = formData.getAll('ingUnit[]');
    const ingCategories = formData.getAll('ingCategory[]');

    const ingredients = [];
    for (let i = 0; i < ingNames.length; i++) {
      if (ingNames[i].trim()) {
        ingredients.push({
          id: `${recipeId}-ing-${i}`,
          recipeId,
          name: ingNames[i],
          amount: parseFloat(ingAmounts[i]) || 1,
          unit: ingUnits[i],
          category: ingCategories[i] || '其他'
        });
      }
    }

    // 擷取步驟表單列
    const stepTexts = formData.getAll('stepText[]');
    const stepDurations = formData.getAll('stepDuration[]');
    const steps = [];
    for (let i = 0; i < stepTexts.length; i++) {
      if (stepTexts[i].trim()) {
        steps.push({
          id: `${recipeId}-step-${i+1}`,
          recipeId,
          stepNumber: i + 1,
          instruction: stepTexts[i],
          duration: parseInt(stepDurations[i]) || 60
        });
      }
    }

    // 寫入 Dexie DB
    await db.recipes.add(newRecipe);
    await db.table('ingredients').bulkAdd(ingredients);
    await db.table('steps').bulkAdd(steps);

    setIsCreateModalOpen(false);
    fetchAllData();
  };

  // 6. 極致廚房烹飪引導模式 (Hero Subsystem: Kitchen Mode)
  
  // 啟動防休眠
  const requestWakeLock = async () => {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        setIsWakeLockActive(true);
        console.log("Screen Wake Lock is active!");
      }
    } catch (err) {
      console.warn("Wake lock failed:", err);
    }
  };

  // 釋放防休眠
  const releaseWakeLock = () => {
    if (wakeLockRef.current) {
      wakeLockRef.current.release();
      wakeLockRef.current = null;
      setIsWakeLockActive(false);
      console.log("Screen Wake Lock released.");
    }
  };

  // 語音聲控模組配置
  const startSpeechRecognition = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.warn("Speech Recognition API not supported in this browser.");
      return;
    }

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'zh-TW';

    rec.onstart = () => {
      setIsListening(true);
      console.log("Speech recognition started listening...");
    };

    rec.onresult = (event) => {
      const last = event.results.length - 1;
      const command = event.results[last][0].transcript.trim().toLowerCase();
      console.log("Speech heard command:", command);

      if (command.includes('下一步') || command.includes('下一頁') || command.includes('接下去')) {
        handleNextStep();
      } else if (command.includes('上一步') || command.includes('上一頁') || command.includes('回頭')) {
        handlePrevStep();
      } else if (command.includes('開始計時') || command.includes('倒數') || command.includes('開始')) {
        handleStartTimer();
      } else if (command.includes('暫停') || command.includes('停止')) {
        handleStopTimer();
      }
    };

    rec.onend = () => {
      // 斷線自動重連，保持廚房持續監聽
      if (cookingRecipe) {
        rec.start();
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const stopSpeechRecognition = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setIsListening(false);
    }
  };

  // 進入烹飪模式入口
  const enterCookingMode = (recipe) => {
    setSelectedRecipe(null);
    setCookingRecipe(recipe);
    setActiveStepIndex(0);
    requestWakeLock();
    startSpeechRecognition();
    
    // 初始化第一個步驟的定時器時間
    const firstStepDuration = recipe.steps[0]?.duration || 60;
    setTimerLeft(firstStepDuration);
    setIsTimerRunning(false);
  };

  // 退出烹飪模式出口
  const exitCookingMode = () => {
    setCookingRecipe(null);
    releaseWakeLock();
    stopSpeechRecognition();
    handleStopTimer();
  };

  // 步驟導航與計時器聯動
  const handleNextStep = () => {
    if (!cookingRecipe) return;
    if (activeStepIndex < cookingRecipe.steps.length - 1) {
      const nextIndex = activeStepIndex + 1;
      setActiveStepIndex(nextIndex);
      handleStopTimer();
      setTimerLeft(cookingRecipe.steps[nextIndex]?.duration || 60);
    }
  };

  const handlePrevStep = () => {
    if (!cookingRecipe || activeStepIndex === 0) return;
    const prevIndex = activeStepIndex - 1;
    setActiveStepIndex(prevIndex);
    handleStopTimer();
    setTimerLeft(cookingRecipe.steps[prevIndex]?.duration || 60);
  };

  // 烹飪定時器核心邏輯
  const handleStartTimer = () => {
    if (isTimerRunning) return;
    setIsTimerRunning(true);
    timerIntervalRef.current = setInterval(() => {
      setTimerLeft(prev => {
        if (prev <= 1) {
          clearInterval(timerIntervalRef.current);
          setIsTimerRunning(false);
          playTimerAlarm();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleStopTimer = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
    }
    setIsTimerRunning(false);
  };

  const playTimerAlarm = () => {
    // 使用瀏覽器 Web Audio API 合成經典的「嗶嗶嗶」廚房定時器警示音，確保完全離線、不依賴網路音訊檔案
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const playBeep = (delay) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, delay); // A5 完美高音
        gain.gain.setValueAtTime(0.5, delay);
        gain.gain.exponentialRampToValueAtTime(0.01, delay + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(delay);
        osc.stop(delay + 0.2);
      };
      
      // 連響三聲
      playBeep(ctx.currentTime);
      playBeep(ctx.currentTime + 0.3);
      playBeep(ctx.currentTime + 0.6);
      
      // 震動回饋 (若在 Android 行動裝置上)
      if ('vibrate' in navigator) {
        navigator.vibrate([200, 100, 200, 100, 200]);
      }
    } catch (e) {
      console.warn("Audio Context failed:", e);
    }
  };

  const formatTimerTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // 食譜內動態倍數縮放份量
  const [servingScale, setServingScale] = useState(1);
  const handleScaleChange = (type) => {
    if (type === 'increment') {
      setServingScale(prev => prev + 0.5);
    } else if (type === 'decrement' && servingScale > 0.5) {
      setServingScale(prev => prev - 0.5);
    }
  };

  return (
    <div className="app-container">
      {/* 頂部 Header */}
      <header className="app-header">
        <div className="brand">
          <i className="fa-solid fa-cookie-bite brand-icon"></i>
          <span className="brand-title">DishKeeper</span>
        </div>
        <div className="header-actions">
          <button className="btn btn-primary btn-sm" onClick={() => setIsCreateModalOpen(true)}>
            <i className="fa-solid fa-plus"></i> 新增食譜
          </button>
        </div>
      </header>

      {/* 主面板分頁 */}
      <main className="app-content">
        
        {/* TAB 1: 探索食譜 */}
        {activeTab === 'explore' && !selectedRecipe && (
          <section className="explore-section">
            <div className="search-filter-bar">
              <div className="search-input-wrapper">
                <i className="fa-solid fa-magnifying-glass"></i>
                <input 
                  type="text" 
                  placeholder="搜尋食譜名稱、食材..." 
                  className="search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <div className="category-tags">
                {categories.map(cat => (
                  <span 
                    key={cat} 
                    className={`category-tag ${selectedCategory === cat ? 'active' : ''}`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat}
                  </span>
                ))}
              </div>
            </div>

            <div className="recipes-grid">
              {filteredRecipes.map(recipe => (
                <div key={recipe.id} className="recipe-card" onClick={() => { setSelectedRecipe(recipe); setServingScale(1); }}>
                  <div className="recipe-image-wrapper">
                    <img src={recipe.imageUrl} alt={recipe.title} className="recipe-image" />
                    <span className="recipe-badge">{recipe.category}</span>
                  </div>
                  <div className="recipe-card-content">
                    <h3 className="recipe-card-title">{recipe.title}</h3>
                    <div className="recipe-card-meta">
                      <span><i className="fa-regular fa-clock"></i> {recipe.prepTime + recipe.cookTime} 分鐘</span>
                      <span><i className="fa-solid fa-users"></i> {recipe.servings} 人份</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 1-2: 食譜詳細頁 */}
        {activeTab === 'explore' && selectedRecipe && (
          <section className="recipe-detail-section">
            <button className="btn btn-secondary mb-4" style={{ marginBottom: '20px' }} onClick={() => setSelectedRecipe(null)}>
              <i className="fa-solid fa-arrow-left"></i> 返回食譜庫
            </button>

            <div className="recipe-detail">
              <div className="recipe-detail-header-img">
                <img src={selectedRecipe.imageUrl} alt={selectedRecipe.title} />
                <div className="recipe-detail-overlay">
                  <h1 className="recipe-detail-title">{selectedRecipe.title}</h1>
                  <p>{selectedRecipe.description}</p>
                </div>
              </div>

              <div className="recipe-detail-body">
                <div className="meta-stats-row">
                  <div className="stat-box">
                    <span className="stat-val">{selectedRecipe.prepTime}m</span>
                    <span className="stat-lbl">準備時間</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-val">{selectedRecipe.cookTime}m</span>
                    <span className="stat-lbl">烹飪時間</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-val">{selectedRecipe.category}</span>
                    <span className="stat-lbl">食譜分類</span>
                  </div>
                </div>

                <div className="detail-columns">
                  {/* 食材明細 */}
                  <div className="detail-ingredients">
                    <h3 className="detail-section-title">所需食材</h3>
                    
                    <div className="servings-controller">
                      <span className="text-sm">調整份量比例：</span>
                      <button onClick={() => handleScaleChange('decrement')}>-</button>
                      <span className="font-bold">{selectedRecipe.servings * servingScale} 人份</span>
                      <button onClick={() => handleScaleChange('increment')}>+</button>
                    </div>

                    <div className="ingredients-list">
                      {selectedRecipe.ingredients.map((ing, idx) => {
                        const scaledAmount = parseFloat(ing.amount);
                        return (
                          <div key={idx} className="ingredient-item">
                            <span className="ing-name">{ing.name}</span>
                            <span className="ing-amount">
                              {!isNaN(scaledAmount) ? (scaledAmount * servingScale).toFixed(1).replace(/\.0$/, '') : ing.amount} {ing.unit}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 烹飪步驟 */}
                  <div className="detail-steps">
                    <h3 className="detail-section-title">烹飪步驟</h3>
                    <div className="steps-list">
                      {selectedRecipe.steps.map(step => (
                        <div key={step.id} className="step-item">
                          <div className="step-num">{step.stepNumber}</div>
                          <div className="step-text">
                            <p>{step.instruction}</p>
                            {step.duration > 0 && (
                              <span className="step-duration">
                                <i className="fa-regular fa-clock"></i> 計時器：{step.duration / 60} 分鐘
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div style={{ marginTop: '30px', display: 'flex', gap: '12px' }}>
                      <button className="btn btn-accent btn-lg w-full" onClick={() => enterCookingMode(selectedRecipe)}>
                        <i className="fa-solid fa-fire-burner"></i> 進入廚房烹飪引導
                      </button>
                      
                      {/* 加入膳食計畫快速鍵 */}
                      <button className="btn btn-secondary" onClick={() => { setActiveTab('plan'); setSelectedRecipe(null); }}>
                        <i className="fa-regular fa-calendar-plus"></i> 排程計畫
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* TAB 2: 膳食計畫日曆 */}
        {activeTab === 'plan' && (
          <section className="plan-section">
            <h2 style={{ marginBottom: '20px', fontFamily: 'var(--font-display)' }}>一週膳食排程計畫</h2>
            <div className="meal-plan-calendar">
              <div className="calendar-grid">
                {daysOfWeek.map(day => {
                  const dayPlans = mealPlans.filter(p => p.planDate === day.key);
                  return (
                    <div key={day.key} className="day-column">
                      <div className="day-header">{day.label}</div>
                      
                      {/* 午餐 */}
                      {['lunch', 'dinner'].map(mealSlot => {
                        const slotPlan = dayPlans.find(p => p.mealType === mealSlot);
                        const recipe = slotPlan ? recipes.find(r => r.id === slotPlan.recipeId) : null;

                        return (
                          <div key={mealSlot} className="meal-slot">
                            <span className="meal-label">{mealSlot === 'lunch' ? '午餐' : '晚餐'}</span>
                            {recipe ? (
                              <div>
                                <span className="meal-recipe-title">{recipe.title}</span>
                                <div className="slot-actions">
                                  <button className="slot-btn" onClick={() => handleRemoveFromPlan(slotPlan.id)}>
                                    <i className="fa-regular fa-trash-can"></i>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'center' }}>
                                <select 
                                  className="form-input" 
                                  style={{ padding: '4px', fontSize: '11px' }}
                                  defaultValue=""
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      handleAddToPlan(e.target.value, day.key, mealSlot);
                                      e.target.value = "";
                                    }
                                  }}
                                >
                                  <option value="" disabled>+ 排入食譜</option>
                                  {recipes.map(r => (
                                    <option key={r.id} value={r.id}>{r.title}</option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* TAB 3: 智慧採買清單 */}
        {activeTab === 'grocery' && (
          <section className="grocery-section">
            <div className="grocery-container">
              <h2 style={{ marginBottom: '6px', fontFamily: 'var(--font-display)' }}>智慧合併採買清單</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '20px' }}>
                已自動累加「膳食計畫」中所排定食譜的食材，並依超市分區歸類。
              </p>

              {/* 手動新增其他採購 */}
              <form className="grocery-add-form" onSubmit={(e) => {
                e.preventDefault();
                const text = e.target.customItem.value;
                handleAddCustomGrocery(text);
                e.target.reset();
              }}>
                <input 
                  type="text" 
                  name="customItem" 
                  placeholder="新增其他生活雜貨（例如：衛生紙、牛奶）" 
                  className="grocery-add-input"
                />
                <button className="btn btn-secondary" type="submit">
                  <i className="fa-solid fa-plus"></i> 新增
                </button>
              </form>

              {/* 渲染各超市分區食材 */}
              {Object.keys(groceryAisles).length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                  <i className="fa-solid fa-basket-shopping" style={{ fontSize: '48px', marginBottom: '12px', opacity: '0.3' }}></i>
                  <p>目前沒有採購項目，請先到日曆規劃幾餐美味食譜吧！</p>
                </div>
              ) : (
                Object.entries(groceryAisles).map(([aisle, items]) => (
                  <div key={aisle} className="grocery-aisle-section">
                    <h3 className="grocery-aisle-title">{aisle}</h3>
                    <div className="grocery-items-list">
                      {items.map((item, idx) => (
                        <div key={item.id} className={`grocery-item ${item.checked ? 'checked' : ''}`}>
                          <input 
                            type="checkbox" 
                            className="grocery-checkbox"
                            checked={item.checked}
                            onChange={() => handleToggleGroceryCheck(item.id, item.isCustom, item.checked)}
                          />
                          <div className="grocery-item-text">
                            <span style={{ fontWeight: '500' }}>{item.name}</span>
                            <span style={{ marginLeft: '8px', color: 'var(--primary)', fontWeight: '600' }}>
                              {item.amount > 0 ? item.amount.toFixed(1).replace(/\.0$/, '') : ''} {item.unit}
                            </span>
                            <span style={{ fontSize: '10px', color: 'var(--text-muted)', marginLeft: '12px', display: 'block' }}>
                              來源：{item.fromRecipes.join(', ')}
                            </span>
                          </div>
                          {item.isCustom && (
                            <button className="grocery-delete-btn" onClick={() => handleDeleteGrocery(item.id, true)}>
                              <i className="fa-regular fa-trash-can"></i>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

      </main>

      {/* 底部導航欄 */}
      <nav className="tab-navigation">
        <button className={`tab-btn ${activeTab === 'explore' ? 'active' : ''}`} onClick={() => { setActiveTab('explore'); setSelectedRecipe(null); }}>
          <i className="fa-solid fa-utensils"></i>
          探索食譜
        </button>
        <button className={`tab-btn ${activeTab === 'plan' ? 'active' : ''}`} onClick={() => setActiveTab('plan')}>
          <i className="fa-regular fa-calendar-days"></i>
          膳食計畫
        </button>
        <button className={`tab-btn ${activeTab === 'grocery' ? 'active' : ''}`} onClick={() => setActiveTab('grocery')}>
          <i className="fa-solid fa-basket-shopping"></i>
          採購清單
        </button>
      </nav>

      {/* ==========================================================================
         A. 全螢幕極致廚房烹飪引導模式 Overlay (Hero Cooking Mode)
         ========================================================================== */}
      {cookingRecipe && (
        <div className="cooking-mode-overlay">
          
          {/* 烹飪模式 Top Header */}
          <div className="cook-header">
            <button className="btn btn-secondary btn-sm" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: 'none' }} onClick={exitCookingMode}>
              <i className="fa-solid fa-xmark"></i> 退出烹飪
            </button>
            <span className="cook-header-title">{cookingRecipe.title}</span>
            <div className={`mic-status-indicator ${isListening ? 'listening' : ''}`}>
              <i className={`fa-solid ${isListening ? 'fa-microphone' : 'fa-microphone-slash'}`}></i>
              {isListening ? '廚房聲控聆聽中' : '無麥克風/關閉聲控'}
            </div>
          </div>

          {/* 烹飪模式主卡片 */}
          <div className="cook-body">
            
            {/* 定時器 */}
            {cookingRecipe.steps[activeStepIndex]?.duration > 0 && (
              <div className="cook-timer-panel">
                <span className="cook-timer-clock">{formatTimerTime(timerLeft)}</span>
                <div style={{ display: 'flex', gap: '10px' }}>
                  {!isTimerRunning ? (
                    <button className="btn btn-primary" onClick={handleStartTimer}>
                      <i className="fa-solid fa-play"></i> 開始計時
                    </button>
                  ) : (
                    <button className="btn btn-danger" onClick={handleStopTimer}>
                      <i className="fa-solid fa-pause"></i> 暫停計時
                    </button>
                  )}
                  <button className="btn btn-secondary" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }} onClick={() => setTimerLeft(cookingRecipe.steps[activeStepIndex]?.duration)}>
                    <i className="fa-solid fa-rotate-left"></i> 重設
                  </button>
                </div>
              </div>
            )}

            {/* 步驟主文字卡 */}
            <div className="cook-step-card">
              <span className="cook-step-num">步驟 {activeStepIndex + 1} / {cookingRecipe.steps.length}</span>
              <p className="cook-step-text">
                {cookingRecipe.steps[activeStepIndex]?.instruction}
              </p>
            </div>

          </div>

          {/* 烹飪模式 Footer 導航 */}
          <div className="cook-footer">
            <div className="cook-progress-bar">
              <div 
                className="cook-progress-fill" 
                style={{ width: `${((activeStepIndex + 1) / cookingRecipe.steps.length) * 100}%` }}
              ></div>
            </div>

            <div className="cook-control-row">
              <button 
                className="btn cook-nav-btn" 
                disabled={activeStepIndex === 0}
                onClick={handlePrevStep}
              >
                <i className="fa-solid fa-chevron-left"></i> 上一步
              </button>

              {activeStepIndex < cookingRecipe.steps.length - 1 ? (
                <button className="btn btn-primary cook-nav-btn" onClick={handleNextStep}>
                  下一步 <i className="fa-solid fa-chevron-right"></i>
                </button>
              ) : (
                <button className="btn btn-accent cook-nav-btn" onClick={exitCookingMode}>
                  完成烹飪！ <i className="fa-solid fa-check"></i>
                </button>
              )}
            </div>

            <p className="voice-tips">
              🔊 廚房雙手油膩？試著對手機大聲說：<strong style={{ color: 'var(--primary)' }}>「下一步」</strong>、<strong style={{ color: 'var(--primary)' }}>「上一步」</strong>或<strong style={{ color: 'var(--primary)' }}>「開始計時」</strong>！
            </p>
          </div>

        </div>
      )}

      {/* ==========================================================================
         B. 手動新增食譜彈出 Modal (Create Recipe Modal)
         ========================================================================== */}
      {isCreateModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2>建立全新個人食譜</h2>
              <button className="slot-btn" style={{ fontSize: '20px' }} onClick={() => setIsCreateModalOpen(false)}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <form onSubmit={handleCreateRecipe}>
              <div className="form-group">
                <label>食譜名稱</label>
                <input type="text" name="title" className="form-input" placeholder="例如：黃金氣炸豆腐" required />
              </div>

              <div className="form-group">
                <label>簡介描述</label>
                <textarea name="description" className="form-input" style={{ minHeight: '60px' }} placeholder="寫點關於這個食譜的風味特點..." required></textarea>
              </div>

              <div className="form-row-3">
                <div>
                  <label>分類標籤</label>
                  <select name="category" className="form-input">
                    <option value="中式家常">中式家常</option>
                    <option value="西式料理">西式料理</option>
                    <option value="甜點烘焙">甜點烘焙</option>
                    <option value="日韓料理">日韓料理</option>
                    <option value="健康減脂">健康減脂</option>
                  </select>
                </div>
                <div>
                  <label>預設份量</label>
                  <input type="number" name="servings" className="form-input" defaultValue="2" required />
                </div>
                <div>
                  <label>準備時間 (分)</label>
                  <input type="number" name="prepTime" className="form-input" defaultValue="10" required />
                </div>
              </div>

              <div className="form-row-3" style={{ gridTemplateColumns: '2fr 1fr 1fr' }}>
                <div>
                  <label>烹飪時間 (分)</label>
                  <input type="number" name="cookTime" className="form-input" defaultValue="10" required />
                </div>
                <div style={{ gridColumn: 'span 2' }}>
                  <label>食譜圖片網址 (選填)</label>
                  <input type="text" name="imageUrl" className="form-input" placeholder="貼上照片連結" />
                </div>
              </div>

              <div style={{ margin: '24px 0 12px 0', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <h4 style={{ marginBottom: '10px' }}>新增食材清單</h4>
                {/* 動態表單列 - 預置 3 列 */}
                {[0, 1, 2].map(idx => (
                  <div key={idx} className="form-row-3" style={{ gridTemplateColumns: '2fr 1fr 1fr' }}>
                    <input type="text" name="ingName[]" className="form-input" placeholder="食材名稱" required={idx === 0} />
                    <input type="text" name="ingAmount[]" className="form-input" placeholder="數量" required={idx === 0} />
                    <input type="text" name="ingUnit[]" className="form-input" placeholder="單位 (如顆、克)" required={idx === 0} />
                    <input type="hidden" name="ingCategory[]" value="其他" />
                  </div>
                ))}
              </div>

              <div style={{ margin: '24px 0 12px 0', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <h4 style={{ marginBottom: '10px' }}>新增烹飪步驟</h4>
                {/* 動態步驟列 - 預置 2 步 */}
                {[1, 2].map(num => (
                  <div key={num} className="form-row-2" style={{ gridTemplateColumns: '3fr 1fr' }}>
                    <input type="text" name="stepText[]" className="form-input" placeholder={`步驟 ${num} 描述`} required={num === 1} />
                    <input type="number" name="stepDuration[]" className="form-input" placeholder="計時秒數" defaultValue="60" required={num === 1} />
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '24px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsCreateModalOpen(false)}>
                  取消
                </button>
                <button type="submit" className="btn btn-primary">
                  建立食譜
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

    </div>
  );
}

// 將 React App 掛載至 DOM 中
const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
