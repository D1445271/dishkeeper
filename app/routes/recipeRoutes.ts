// app/routes/recipeRoutes.ts
import { Router, Request, Response } from 'express';
import { Recipe, Ingredient, Step, sequelize } from '../models';
import axios from 'axios';
import * as cheerio from 'cheerio';

const router = Router();

// ==========================================================================
// 1. 食譜自動解析抓取 API (POST /scrape)
// ==========================================================================
router.post('/scrape', async (req: Request, res: Response) => {
  try {
    const { url } = req.body;
    if (!url || !url.startsWith('http')) {
      return res.status(400).json({ success: false, error: '請提供有效的食譜網址' });
    }

    console.log(`[Scraper] 正在嘗試解析食譜網址: ${url}`);

    // 1. 下載目標網頁 HTML
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7'
      },
      timeout: 10000 // 10秒逾時
    });
    
    const html = response.data;
    const $ = cheerio.load(html);

    // 2. 解析變數
    let title = '';
    let description = '';
    let servings = 2;
    let imageUrl = '';
    let ingredients: { name: string; amount: number; unit: string; category: string }[] = [];
    let steps: { stepNumber: number; instruction: string; duration: number }[] = [];

    // 3. 解析策略 A：尋找網頁中的 application/ld+json 標籤 (最精準)
    const ldJsonScripts = $('script[type="application/ld+json"]');
    ldJsonScripts.each((_, el) => {
      try {
        const text = $(el).html();
        if (!text) return;
        
        const parsed = JSON.parse(text);
        // 尋找 @type 為 Recipe 的物件 (有些網站會包裝在 @graph 陣列中)
        const findRecipe = (obj: any): any => {
          if (!obj) return null;
          if (obj['@type'] === 'Recipe') return obj;
          if (obj['@graph'] && Array.isArray(obj['@graph'])) {
            return obj['@graph'].find((item: any) => item['@type'] === 'Recipe');
          }
          if (Array.isArray(obj)) {
            return obj.find((item: any) => item['@type'] === 'Recipe');
          }
          return null;
        };

        const recipeObj = findRecipe(parsed);
        if (recipeObj) {
          title = recipeObj.name || title;
          description = recipeObj.description || description;
          servings = parseInt(recipeObj.recipeYield) || servings;
          
          if (recipeObj.image) {
            imageUrl = Array.isArray(recipeObj.image) 
              ? recipeObj.image[0] 
              : (typeof recipeObj.image === 'object' ? recipeObj.image.url : recipeObj.image);
          }

          // 結構化食材
          if (Array.isArray(recipeObj.recipeIngredient)) {
            ingredients = recipeObj.recipeIngredient.map((ingStr: string) => {
              return {
                name: ingStr,
                amount: 1,
                unit: '適量',
                category: '其他'
              };
            });
          }

          // 結構化步驟
          if (Array.isArray(recipeObj.recipeInstructions)) {
            steps = recipeObj.recipeInstructions.map((stepObj: any, idx: number) => {
              const textContent = typeof stepObj === 'string' 
                ? stepObj 
                : (stepObj.text || stepObj.name || '');
              return {
                stepNumber: idx + 1,
                instruction: textContent,
                duration: 60 // 預設 60 秒計時
              };
            });
          }
        }
      } catch (err) {
        console.warn('[Scraper Warning] JSON-LD 解析失敗，切換至傳統 selector 降級策略');
      }
    });

    // 4. 解析策略 B：傳統 CSS Selector 降級機制 (若 JSON-LD 無效)
    if (!title) {
      title = $('h1').text().trim() || $('title').text().trim();
      description = $('meta[name="description"]').attr('content') || '';
      imageUrl = $('img[src^="http"]').first().attr('src') || '';
      
      // 模擬從常見網誌的食材列表元素抓取
      $('.ingredient, [class*="ingredient-item"], [itemprop="recipeIngredient"]').each((_, el) => {
        const text = $(el).text().trim();
        if (text) ingredients.push({ name: text, amount: 1, unit: '適量', category: '其他' });
      });

      // 模擬從常見網誌的步驟元素抓取
      $('.step, [class*="step-item"], [itemprop="recipeInstructions"] p').each((idx, el) => {
        const text = $(el).text().trim();
        if (text) steps.push({ stepNumber: idx + 1, instruction: text, duration: 60 });
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        title,
        description,
        servings,
        imageUrl,
        ingredients,
        steps
      }
    });

  } catch (err: any) {
    console.error('[Scraper Error]:', err);
    return res.status(500).json({ success: false, error: `食譜抓取失敗: ${err.message}` });
  }
});

// ==========================================================================
// 2. 取得所有食譜清單 (GET /)
// ==========================================================================
router.get('/', async (req: Request, res: Response) => {
  try {
    const userId = "user-default"; // 模擬認證用戶
    const { category, search } = req.query;

    const whereClause: any = { userId };
    if (category) {
      whereClause.category = category as string;
    }
    
    const recipes = await Recipe.findAll({
      where: whereClause,
      include: [
        { model: Ingredient, as: 'ingredients' },
        { model: Step, as: 'steps' }
      ],
      order: [['updatedAt', 'DESC']]
    });

    let filtered = recipes;
    if (search) {
      const q = (search as string).toLowerCase();
      filtered = recipes.filter(r => 
        r.title.toLowerCase().includes(q) || 
        (r.description && r.description.toLowerCase().includes(q))
      );
    }

    return res.status(200).json({ success: true, data: filtered });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================================================
// 3. 取得單一食譜明細 (GET /:id)
// ==========================================================================
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const recipe = await Recipe.findByPk(id, {
      include: [
        { model: Ingredient, as: 'ingredients' },
        { model: Step, as: 'steps' }
      ]
    });

    if (!recipe) {
      return res.status(404).json({ success: false, error: '找不到該食譜' });
    }

    return res.status(200).json({ success: true, data: recipe });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================================================
// 4. 手動建立新食譜 (POST /)
// ==========================================================================
router.post('/', async (req: Request, res: Response) => {
  const transaction = await sequelize.transaction();
  try {
    const userId = "user-default";
    const { title, description, category, servings, prepTime, cookTime, imageUrl, notes, ingredients, steps } = req.body;

    const recipe = await Recipe.create({
      userId,
      title,
      description,
      category,
      servings: servings || 2,
      prepTime,
      cookTime,
      imageUrl,
      notes,
      dirty: true,
      updatedAt: new Date()
    }, { transaction });

    if (ingredients && Array.isArray(ingredients)) {
      const ingsToInsert = ingredients.map(ing => ({
        recipeId: recipe.id,
        name: ing.name,
        amount: ing.amount,
        unit: ing.unit,
        category: ing.category || '其他'
      }));
      await Ingredient.bulkCreate(ingsToInsert, { transaction });
    }

    if (steps && Array.isArray(steps)) {
      const stepsToInsert = steps.map((step, idx) => ({
        recipeId: recipe.id,
        stepNumber: step.stepNumber || (idx + 1),
        instruction: step.instruction,
        imageUrl: step.imageUrl,
        duration: step.duration || 60
      }));
      await Step.bulkCreate(stepsToInsert, { transaction });
    }

    await transaction.commit();
    
    const fullRecipe = await Recipe.findByPk(recipe.id, {
      include: [
        { model: Ingredient, as: 'ingredients' },
        { model: Step, as: 'steps' }
      ]
    });

    return res.status(201).json({ success: true, data: fullRecipe });
  } catch (err: any) {
    await transaction.rollback();
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================================================
// 5. 修改食譜內容 (PUT /:id)
// ==========================================================================
router.put('/:id', async (req: Request, res: Response) => {
  const transaction = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { title, description, category, servings, prepTime, cookTime, imageUrl, notes, ingredients, steps } = req.body;

    const recipe = await Recipe.findByPk(id);
    if (!recipe) {
      await transaction.rollback();
      return res.status(404).json({ success: false, error: '找不到欲修改的食譜' });
    }

    await recipe.update({
      title,
      description,
      category,
      servings,
      prepTime,
      cookTime,
      imageUrl,
      notes,
      dirty: true,
      updatedAt: new Date()
    }, { transaction });

    await Ingredient.destroy({ where: { recipeId: id }, transaction });
    if (ingredients && Array.isArray(ingredients)) {
      const ingsToInsert = ingredients.map(ing => ({
        recipeId: id,
        name: ing.name,
        amount: ing.amount,
        unit: ing.unit,
        category: ing.category || '其他'
      }));
      await Ingredient.bulkCreate(ingsToInsert, { transaction });
    }

    await Step.destroy({ where: { recipeId: id }, transaction });
    if (steps && Array.isArray(steps)) {
      const stepsToInsert = steps.map((step, idx) => ({
        recipeId: id,
        stepNumber: step.stepNumber || (idx + 1),
        instruction: step.instruction,
        imageUrl: step.imageUrl,
        duration: step.duration || 60
      }));
      await Step.bulkCreate(stepsToInsert, { transaction });
    }

    await transaction.commit();

    const fullRecipe = await Recipe.findByPk(id, {
      include: [
        { model: Ingredient, as: 'ingredients' },
        { model: Step, as: 'steps' }
      ]
    });

    return res.status(200).json({ success: true, data: fullRecipe });
  } catch (err: any) {
    await transaction.rollback();
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================================================
// 6. 刪除食譜 (DELETE /:id)
// ==========================================================================
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const recipe = await Recipe.findByPk(id);
    if (!recipe) {
      return res.status(404).json({ success: false, error: '找不到欲刪除的食譜' });
    }

    await recipe.destroy();
    return res.status(200).json({ success: true, message: '食譜刪除成功' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
