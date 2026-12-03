import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '15mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface CanteenMenuItemPayload {
  id: string;
  name: string;
  price: number;
  category: string;
  available: boolean;
}

interface CanteenPayload {
  name: string;
  location: string;
  status: string;
  crowdLevel: string;
  availableSeats: number;
  totalSeats: number;
  thaliPrice: number;
  timings: string;
  menuItems: CanteenMenuItemPayload[];
}

app.post('/api/gemini/meal-finder', async (req, res) => {
  try {
    const { query, canteen } = req.body as {
      query?: string;
      canteen?: CanteenPayload;
    };

    if (!query || !query.trim()) {
      res.status(400).json({ error: 'Please enter what you feel like eating.' });
      return;
    }

    if (!canteen || !Array.isArray(canteen.menuItems)) {
      res.status(400).json({ error: 'NMIET Canteen menu data is not loaded yet.' });
      return;
    }

    const ai = getGeminiClient();

    const availableItems = canteen.menuItems.filter((item) => item.available);

    const prompt = `Student request at NMIET Campus Canteen (Talegaon): "${query.trim()}"

Live Canteen State:
- Status: ${canteen.status}
- Crowd Level: ${canteen.crowdLevel}
- Available Seats: ${canteen.availableSeats} / ${canteen.totalSeats}
- Standard Thali Price: ₹${canteen.thaliPrice}

Available Menu Items & Prices:
${JSON.stringify(
  availableItems.map((i) => ({
    name: i.name,
    priceINR: i.price,
    category: i.category,
  })),
  null,
  2
)}

Recommend the single best item or combo from NMIET Canteen's live menu that matches the student's craving and budget in INR. Use exact dish names and exact prices from the menu above.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a practical NMIET Talegaon campus canteen meal advisor. Recommend only from the provided menu items and exact prices. Keep it concise and helpful.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: {
              type: Type.STRING,
              description: 'Short catchy 4-8 word combo title, e.g. "Spicy Paneer Thali + Masala Chai".',
            },
            reason: {
              type: Type.STRING,
              description: '1-2 concise sentences explaining why this combo fits the craving and budget.',
            },
            recommendedItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  price: { type: Type.NUMBER },
                  category: { type: Type.STRING },
                },
                required: ['name', 'price', 'category'],
              },
              description: 'Exact menu items from NMIET Canteen to add to the booking.',
            },
            totalEstimatedCost: {
              type: Type.NUMBER,
              description: 'Exact sum of recommendedItems prices in INR.',
            },
            crowdNote: {
              type: Type.STRING,
              description: 'Short note on current NMIET canteen crowd and free seats.',
            },
          },
          required: [
            'headline',
            'reason',
            'recommendedItems',
            'totalEstimatedCost',
            'crowdNote',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    console.error('Gemini meal-finder error:', err);
    const message = err instanceof Error ? err.message : 'Failed to find matching meal.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/gemini/scan-menu', async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || !mimeType) {
      res.status(400).json({ error: 'Please provide an image of the menu & price board.' });
      return;
    }

    const ai = getGeminiClient();

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const imagePart = {
      inlineData: {
        mimeType,
        data: cleanBase64,
      },
    };

    const textPart = {
      text: `Read this handwritten or printed Indian college canteen menu & price board carefully.
Extract every visible food/drink item along with its price in INR and categorize each item into one of:
- "Breakfast & Snacks"
- "Lunch"
- "Dinner"
If a single overall Thali price is shown, also return it in detectedThaliPrice (otherwise null). If an item has no explicit price next to it, use the board's thali price or 50 as a sensible default and mention it in boardNotes.`,
    };

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts: [imagePart, textPart] },
      config: {
        systemInstruction:
          'You transcribe Indian college canteen menu and price boards into structured JSON. Only include items visibly on the board.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  price: { type: Type.NUMBER },
                  category: {
                    type: Type.STRING,
                    description: 'Must be "Breakfast & Snacks", "Lunch", or "Dinner".',
                  },
                },
                required: ['name', 'price', 'category'],
              },
            },
            detectedThaliPrice: {
              type: Type.NUMBER,
              nullable: true,
              description: 'Thali price in INR if visible on the board, else null.',
            },
            boardNotes: {
              type: Type.STRING,
              description: 'Brief summary of items and prices extracted from the board.',
            },
          },
          required: ['items', 'boardNotes'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    console.error('Gemini scan-menu error:', err);
    const message = err instanceof Error ? err.message : 'Failed to scan menu board image.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NMIET Canteen server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
