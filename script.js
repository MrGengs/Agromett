// Global variables
let currentSection = 'dashboard';
let weatherData = [];
let harvestData = [];
let currentPrediction = null; // Store current prediction data
let userPlantType = null; // Store user's most common plant type from predictions
let userPlantTypes = []; // Store all unique plant types from user's predictions

// Gemini readiness cache & configuration
let geminiStatusChecked = false;
let geminiIsReady = false;
let geminiAvailableModels = [];
// Get API key from config.js (must be loaded before this script)
const GEMINI_API_KEY = (typeof CONFIG !== 'undefined' && CONFIG.GEMINI_API_KEY) 
    ? CONFIG.GEMINI_API_KEY 
    : (typeof window !== 'undefined' && window.CONFIG && window.CONFIG.GEMINI_API_KEY)
        ? window.CONFIG.GEMINI_API_KEY
        : '';
// Stable production models - prioritized by stability and availability
// Only using the most stable models to avoid quota and permission issues
const GEMINI_MODEL_FALLBACKS = [
    'models/gemini-1.5-flash',      // Most stable and fast - PRIMARY
    'models/gemini-1.5-pro'         // Most capable and stable - SECONDARY
];

// DOM Content Loaded
document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
    setupEventListeners();
    loadSampleData();
    updateCharts();
});

// Initialize Application
function initializeApp() {
    // Set current date and time
    updateDateTime();
    
    // Initialize charts
    initializeCharts();
    
    // Input data page: pre-check Gemini readiness
    const currentPage = getCurrentPage();
    if (currentPage === 'inventori.html') {
        console.log('Input Data page detected. Checking Gemini readiness...');
        ensureGeminiReady(GEMINI_API_KEY).then(isReady => {
            console.log(`Gemini ready status on load: ${isReady ? 'READY' : 'NOT READY'} (models: ${geminiAvailableModels.length})`);
        });
    }
    
    // Dashboard page: subscribe to real-time weather data
    if (currentPage === 'home.html' || currentPage === '') {
        // Load user's plant type from predictions
        loadUserPlantType();
        subscribeToRealtimeWeather();
    }
    
    // AI Recommendation is now part of inventori.html, handled by sub-nav tabs
    
    // History page: load data
    if (currentPage === 'riwayat.html') {
        // Load weather data (sample data for now)
        loadSampleData();
        
        // Check if harvest tab is active on page load
        const harvestTabPane = document.getElementById('harvest-tab');
        const isHarvestTabActive = harvestTabPane && harvestTabPane.classList.contains('active');
        
        if (isHarvestTabActive) {
            // If harvest tab is active, load data after a short delay
            setTimeout(() => {
                loadHarvestHistoryData();
            }, 500);
        } else {
            // Otherwise, just prepare the data loading (will be triggered when tab is clicked)
            console.log('Harvest tab not active on page load, will load when tab is clicked');
        }
    }
    
    // Prediksi page: load predictions list
    if (currentPage === 'prediksi.html') {
        loadPredictionsList();
        // Set up refresh button handlers
        setupPredictionRefreshHandlers();
        // Set up location button handler
        setupLocationHandler();
    }
    
    // Input Data page: check if AI Rekomendasi tab should load recommendations
    if (currentPage === 'inventori.html') {
        const aiRekTab = document.querySelector('[data-subtab="ai-rekomendasi"]');
        if (aiRekTab && aiRekTab.classList.contains('active')) {
            setTimeout(() => {
                subscribeToRealtimeWeather();
                setupUrgentActionCard();
                loadAIRecommendations();
            }, 1000);
        }
    }
    
    // Start periodic updates
    setInterval(updateDateTime, 60000); // Update time every minute
}

// Setup Event Listeners
function setupEventListeners() {
    // Set active nav item based on current page
    setActiveNavItem();
    
    // Form submission (if form exists)
    const farmForm = document.getElementById('farm-data-form');
    if (farmForm) {
        farmForm.addEventListener('submit', handleFormSubmission);
    }
    
    // Inventory form submission
    const inventoryForm = document.getElementById('inventory-form-submit');
    if (inventoryForm) {
        inventoryForm.addEventListener('submit', handleInventorySubmission);
    }
    
    // Harvest form submission
    const harvestForm = document.getElementById('harvest-form-submit');
    if (harvestForm) {
        harvestForm.addEventListener('submit', handleHarvestSubmission);
    }
    
    // Top navigation tabs (Input Data / Prediksi)
    document.querySelectorAll('.top-nav-tab').forEach(btn => {
        btn.addEventListener('click', handleTopNavTabChange);
    });
    
    // Sub navigation tabs (Inventory / Hasil Panen)
    document.querySelectorAll('.sub-nav-tab').forEach(btn => {
        btn.addEventListener('click', handleSubNavTabChange);
    });
    
    // Sync button
    const syncBtn = document.getElementById('sync-btn');
    if (syncBtn) {
        syncBtn.addEventListener('click', handleSync);
    }
    
    // Alert close button
    const closeAlert = document.getElementById('close-alert');
    if (closeAlert) {
        closeAlert.addEventListener('click', closeWeatherAlert);
    }
    
    // Tab navigation
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', handleTabChange);
    });
    
    // Export buttons
    document.querySelectorAll('.export-btn').forEach(btn => {
        btn.addEventListener('click', handleExport);
    });
    
    // Save prediction button
    const saveBtn = document.querySelector('.save-btn');
    if (saveBtn) {
        saveBtn.addEventListener('click', handleSavePrediction);
    }
    
    // Initialize date inputs for harvest form
    initializeHarvestDateInputs();
    
    // Load inventory and harvest data if on input-data page
    const currentPage = getCurrentPage();
    if (currentPage === 'inventori.html') {
        loadInventoryData();
        loadHarvestData();
    }
}

// Set Active Nav Item based on current page
function setActiveNavItem() {
    const currentPage = getCurrentPage();
    document.querySelectorAll('.nav-item').forEach(item => {
        const href = item.getAttribute('href');
        if (href === currentPage || (currentPage === '' && href === 'home.html')) {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });
}

function getCurrentPage() {
    return window.location.pathname.split('/').pop() || 'home.html';
}

function extractGeminiText(candidate) {
    const collected = [];

    const pushText = value => {
        if (typeof value === 'string' && value.trim()) {
            collected.push(value.trim());
        }
    };

    const collectFromParts = parts => {
        if (!Array.isArray(parts)) return;
        parts.forEach(part => {
            if (!part) return;
            if (typeof part.text === 'string') {
                pushText(part.text);
            } else if (part.functionCall?.args) {
                pushText(JSON.stringify(part.functionCall.args));
            } else if (part.functionResponse?.result) {
                pushText(JSON.stringify(part.functionResponse.result));
            } else if (part.functionResponse?.response) {
                pushText(JSON.stringify(part.functionResponse.response));
            } else if (part.inlineData?.data) {
                pushText(part.inlineData.data);
            } else if (typeof part === 'string') {
                pushText(part);
            }
        });
    };

    collectFromParts(candidate.content?.parts);
    collectFromParts(candidate.parts);
    collectFromParts(candidate.output?.parts);

    if (!collected.length && typeof candidate.output === 'string') {
        pushText(candidate.output);
    }
    if (!collected.length && Array.isArray(candidate.output)) {
        collectFromParts(candidate.output);
    }
    if (!collected.length && typeof candidate.text === 'string') {
        pushText(candidate.text);
    }

    if (!collected.length && candidate.groundingMetadata?.webSearchQueries) {
        pushText(candidate.groundingMetadata.webSearchQueries.join('\n'));
    }

    return collected.join('\n');
}

// Navigation Handler (kept for backward compatibility, but navigation now uses links)
function handleNavigation(e) {
    // Navigation is now handled by HTML links, but we keep this for any dynamic navigation
    const target = e.currentTarget.getAttribute('data-target');
    
    if (target) {
        // Remove active class from all nav items
        document.querySelectorAll('.nav-item').forEach(nav => {
            nav.classList.remove('active');
        });
        
        // Add active class to clicked nav item
        e.currentTarget.classList.add('active');
        
        // Hide all sections
        document.querySelectorAll('.section').forEach(section => {
            section.classList.remove('active');
        });
        
        // Show target section
        const targetSection = document.getElementById(target);
        if (targetSection) {
            targetSection.classList.add('active');
        }
        
        currentSection = target;
        
        // Update charts when switching to history section
        if (target === 'history') {
            updateHistoryCharts();
        }
    }
}

// Form Submission Handler
async function handleFormSubmission(e) {
    e.preventDefault();
    
    // Check if user is authenticated
    const { getCurrentUser } = await import('./firebase-auth.js');
    const user = await getCurrentUser();
    
    if (!user) {
        showNotification('Please login first to save data', 'error');
        setTimeout(() => {
            window.location.href = 'auth.html';
        }, 2000);
        return;
    }
    
    const currentPage = getCurrentPage();
    const farmName = document.getElementById('farm-name')?.value.trim();
    const latitude = document.getElementById('user-latitude')?.value;
    const longitude = document.getElementById('user-longitude')?.value;
    const address = document.getElementById('user-address')?.value;
    
    // Validate location
    if (!latitude || !longitude || !address) {
        showNotification('Please allow location access to get accurate predictions based on weather in your area', 'error');
        return;
    }
    
    const formData = {
        farmName: farmName || `Farm ${document.getElementById('plant-type').value}`,
        plantType: document.getElementById('plant-type').value,
        landArea: parseFloat(document.getElementById('land-area').value),
        growthPhase: document.getElementById('growth-phase').value,
        soilType: document.getElementById('soil-type').value,
        latitude: parseFloat(latitude),
        longitude: parseFloat(longitude),
        address: address
    };
    
    // Validate form
    if (!formData.plantType || !formData.landArea || !formData.growthPhase) {
        showNotification('Please complete all required fields', 'error');
        return;
    }
    
    // Show loading state
    const submitBtn = document.querySelector('.submit-btn');
    const originalText = submitBtn.innerHTML;
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Calculating with AI...';
    submitBtn.disabled = true;
    
    try {
        // Calculate predictions using Gemini AI
        const predictions = await calculatePredictionsWithGemini(formData);
        
        // If on prediksi.html page, save the prediction
        if (currentPage === 'prediksi.html') {
            console.log('=== SAVING PREDICTION ===');
            console.log('predictions object:', predictions);
            console.log('predictions.harvestDays:', predictions.harvestDays);
            console.log('predictions.harvestDate:', predictions.harvestDate);
            
            // Calculate harvestDays from harvestDate if not provided
            let harvestDays = Number(predictions.harvestDays) || 0;
            if (harvestDays === 0 && predictions.harvestDate) {
                try {
                    const now = new Date();
                    const harvestDate = new Date(predictions.harvestDate);
                    if (!isNaN(harvestDate.getTime())) {
                        harvestDays = Math.ceil((harvestDate - now) / (1000 * 60 * 60 * 24));
                        console.log('Calculated harvestDays from harvestDate:', harvestDays, 'days');
                    }
                } catch (e) {
                    console.warn('Error calculating harvestDays from harvestDate:', e);
                }
            }
            
            const predictionData = {
                ...formData,
                ...predictions,
                createdAt: new Date(),
                lastUpdated: new Date(),
                status: 'active',
                daysRemaining: harvestDays || 0,
                harvestDays: harvestDays || 0,
                latitude: formData.latitude,
                longitude: formData.longitude,
                address: formData.address
            };
            
            console.log('predictionData to save:', predictionData);
            console.log('predictionData.harvestDays:', predictionData.harvestDays);
            console.log('predictionData.daysRemaining:', predictionData.daysRemaining);
            
            const { savePredictionToFirestore } = await import('./firebase-auth.js');
            await savePredictionToFirestore(user.uid, predictionData);
            
            showNotification('Prediction saved successfully', 'success');
            
            // Reset form
            e.target.reset();
            
            // Reload predictions list
            loadPredictionsList();
        } else {
            // Display results only if AI succeeds (for old input-data page)
            displayPredictionResults(predictions);
        }
    } catch (error) {
        console.error('Error calculating predictions:', error);
        
        // Get user-friendly error message
        let errorMessage = 'AI Error: Failed to connect to AI Gemini.';
        if (error.message) {
            if (error.message.includes('AI Gemini')) {
                errorMessage = error.message;
            } else if (error.message.includes('404') || error.message.includes('not found') || error.message.includes('not supported')) {
                errorMessage = 'AI Error: Gemini model is not available. Check API key or try again later.';
            } else if (error.message.includes('API key') || error.message.includes('authentication') || error.message.includes('403')) {
                errorMessage = 'AI Error: Invalid API key or no access to Gemini model.';
            } else if (error.message.includes('network') || error.message.includes('fetch') || error.message.includes('Failed to fetch')) {
                errorMessage = 'AI Error: Failed to connect to AI server. Check your internet connection.';
            } else {
                errorMessage = `AI Error: ${error.message}`;
            }
        }
        
        // Show error notification - no output displayed
        showNotification(errorMessage, 'error');
        
        // Clear any previous results
        const resultsContainer = document.getElementById('prediction-results');
        if (resultsContainer) {
            resultsContainer.innerHTML = '';
            resultsContainer.style.display = 'none';
        }
    } finally {
        // Restore button state
        submitBtn.innerHTML = originalText;
        submitBtn.disabled = false;
    }
}

// Ensure Gemini API readiness (only checked once per session)
async function ensureGeminiReady(apiKey) {
    if (geminiStatusChecked) {
        console.log(`Gemini readiness status: ${geminiIsReady ? 'READY' : 'NOT READY'} (${geminiAvailableModels.length} models cached)`);
        return geminiIsReady;
    }
    
    geminiStatusChecked = true;
    try {
        const healthUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
        const healthResponse = await fetch(healthUrl);
        if (healthResponse.ok) {
            const healthData = await healthResponse.json();
            geminiAvailableModels = (healthData.models || [])
                .filter(model => Array.isArray(model.supportedGenerationMethods) && model.supportedGenerationMethods.includes('generateContent'))
                .map(model => model.name);
            geminiIsReady = geminiAvailableModels.length > 0;
            console.log(`Gemini readiness check: ${geminiIsReady ? 'READY' : 'NOT READY'} (${geminiAvailableModels.length} models with generateContent)`);
            if (geminiAvailableModels.length) {
                console.log('Gemini models available:', geminiAvailableModels.slice(0, 10));
            }
        } else {
            console.warn('Gemini readiness check failed:', healthResponse.status, healthResponse.statusText);
            geminiIsReady = false;
        }
    } catch (error) {
        console.error('Gemini readiness check error:', error);
        geminiIsReady = false;
    }
    
    return geminiIsReady;
}

// Calculate Predictions with Gemini AI
async function calculatePredictionsWithGemini(formData) {
    const { plantType, landArea, growthPhase, soilType, latitude, longitude, address } = formData;
    
    // Get weather data for the location
    let weatherData = null;
    if (latitude && longitude) {
        try {
            weatherData = await getWeatherData(latitude, longitude);
        } catch (error) {
            console.error('Error getting weather data:', error);
            // Continue without weather data if API fails
        }
    }
    
    // IMPORTANT: Make sure Generative Language API is enabled in Google Cloud Console
    // Go to: APIs & Services > Library > Search "Generative Language API" > Enable
    
    // Use only the proven working model: gemini-2.0-flash with v1beta endpoint
    const modelName = 'models/gemini-2.0-flash';
    const apiVersion = 'v1beta';
    
    // Create prompt for Gemini
    const plantNames = {
        'padi': 'Padi',
        'jagung': 'Jagung',
        'kedelai': 'Kedelai',
        'cabe': 'Cabe',
        'tomat': 'Tomat',
        'bawang': 'Bawang Merah'
    };
    
    const phaseNames = {
        'persemaian': 'Persemaian',
        'vegetatif': 'Vegetatif',
        'generatif': 'Generatif',
        'panen': 'Panen'
    };
    
    // Calculate base values for reference
    const baseProductivity = {
        'padi': { min: 5.5, max: 7.0, price: 5000, days: 120 },
        'jagung': { min: 7.0, max: 9.0, price: 3000, days: 100 },
        'kedelai': { min: 2.0, max: 3.0, price: 8000, days: 80 },
        'cabe': { min: 12.0, max: 18.0, price: 25000, days: 90 },
        'tomat': { min: 15.0, max: 25.0, price: 7000, days: 75 },
        'bawang': { min: 10.0, max: 15.0, price: 12000, days: 70 }
    };
    
    const phaseMultipliers = {
        'biji': 0.05,
        'tunas': 0.15,
        'persemaian': 0.1,
        'vegetatif': 0.5,
        'generatif': 0.8,
        'panen': 1.0
    };
    
    const soilMultipliers = {
        'lempung': 1.0,
        'berpasir': 0.8,
        'liat': 0.9,
        'gambut': 1.1
    };
    
    const plantData = baseProductivity[plantType] || baseProductivity.padi;
    const phaseMultiplier = phaseMultipliers[growthPhase] || 1.0;
    const soilMultiplier = soilMultipliers[soilType || 'lempung'] || 1.0;
    
    // Build weather information for prompt
    let weatherInfo = '';
    if (weatherData) {
        weatherInfo = `
DATA CUACA AKHIR-AKHIR INI DI LOKASI LAHAN:
- Lokasi: ${address || `${latitude}, ${longitude}`}
- Suhu Rata-rata: ${weatherData.tempAvg}°C (Min: ${weatherData.tempMin}°C, Max: ${weatherData.tempMax}°C)
- Kelembaban Rata-rata: ${weatherData.humidityAvg}%
- Curah Hujan: ${weatherData.rainfall} mm
- Kecepatan Angin: ${weatherData.windSpeed} km/jam
- Kondisi Cuaca: ${weatherData.condition}
- Catatan: Data cuaca ini adalah rata-rata dari ${weatherData.days} hari terakhir di lokasi lahan

PENGARUH CUACA TERHADAP PREDIKSI:
- ${weatherData.impact || 'Pertimbangkan kondisi cuaca ini dalam perhitungan produktivitas'}
`;
    } else {
        weatherInfo = `
CATATAN: Data cuaca tidak tersedia untuk lokasi ini. Gunakan estimasi standar berdasarkan kondisi iklim Indonesia.
`;
    }
    
    const prompt = `Kamu adalah ahli pertanian Indonesia yang berpengalaman. Hitung prediksi produktivitas pertanian dengan data berikut:

DATA INPUT:
- Jenis Tanaman: ${plantNames[plantType] || plantType}
- Luas Lahan: ${landArea} hektar
- Fase Pertumbuhan: ${phaseNames[growthPhase] || growthPhase}
- Jenis Tanah: ${soilType || 'Lempung'}
${weatherInfo}

REFERENSI DATA PRODUKTIVITAS INDONESIA:
- Padi: 5.5-7.0 ton/ha, harga Rp 5.000/kg, umur panen 120 hari
- Jagung: 7.0-9.0 ton/ha, harga Rp 3.000/kg, umur panen 100 hari
- Kedelai: 2.0-3.0 ton/ha, harga Rp 8.000/kg, umur panen 80 hari
- Cabe: 12.0-18.0 ton/ha, harga Rp 25.000/kg, umur panen 90 hari
- Tomat: 15.0-25.0 ton/ha, harga Rp 7.000/kg, umur panen 75 hari
- Bawang Merah: 10.0-15.0 ton/ha, harga Rp 12.000/kg, umur panen 70 hari

FAKTOR KOREKSI:
Fase Pertumbuhan:
- Persemaian: 10% dari produktivitas maksimal
- Vegetatif: 50% dari produktivitas maksimal
- Generatif: 80% dari produktivitas maksimal
- Panen: 100% dari produktivitas maksimal

Jenis Tanah:
- Lempung: 100% (optimal untuk pertanian)
- Berpasir: 80% (kurang optimal, drainase cepat)
- Liat: 90% (sedikit kurang optimal)
- Gambut: 110% (sangat subur)

PERHITUNGAN DETAIL (WAJIB DIHITUNG OLEH AI):
Berdasarkan data input:
- Produktivitas dasar ${plantNames[plantType] || plantType}: ${((plantData.min + plantData.max) / 2).toFixed(2)} ton/ha
- Fase ${phaseNames[growthPhase] || growthPhase}: ${(phaseMultiplier * 100).toFixed(0)}% dari produktivitas
- Jenis tanah ${soilType || 'Lempung'}: ${(soilMultiplier * 100).toFixed(0)}% faktor koreksi
- Luas lahan: ${landArea} ha
${weatherData ? `- Faktor cuaca: Sesuaikan dengan kondisi cuaca akhir-akhir ini di lokasi (${weatherData.condition})` : ''}

Hitung dengan langkah:
1. Produktivitas dasar per ha = ${((plantData.min + plantData.max) / 2).toFixed(2)} ton/ha
2. Aplikasikan faktor fase pertumbuhan: ${((plantData.min + plantData.max) / 2).toFixed(2)} × ${phaseMultiplier.toFixed(2)} = ${((plantData.min + plantData.max) / 2 * phaseMultiplier).toFixed(2)} ton/ha
3. Aplikasikan faktor jenis tanah: ${((plantData.min + plantData.max) / 2 * phaseMultiplier).toFixed(2)} × ${soilMultiplier.toFixed(2)} = ${((plantData.min + plantData.max) / 2 * phaseMultiplier * soilMultiplier).toFixed(2)} ton/ha
${weatherData ? `4. PENTING - Aplikasikan faktor cuaca berdasarkan data cuaca akhir-akhir ini:
   - Kondisi: ${weatherData.condition}
   - Suhu rata-rata: ${weatherData.tempAvg}°C (${weatherData.tempMin}°C - ${weatherData.tempMax}°C)
   - Curah hujan: ${weatherData.rainfall} mm
   - Kelembaban: ${weatherData.humidityAvg}%
   
   Sesuaikan produktivitas berdasarkan kondisi cuaca:
   * Jika suhu optimal (25-30°C) dan hujan cukup (30-80mm): tambahkan 5-10% ke hasil langkah 3
   * Jika suhu terlalu tinggi (>35°C) atau terlalu rendah (<20°C): kurangi 10-15%
   * Jika hujan berlebihan (>100mm): kurangi 5-10% (risiko penyakit dan genangan)
   * Jika hujan kurang (<20mm): kurangi 5-10% (perlu irigasi tambahan)
   * Jika kelembaban optimal (60-80%): tidak ada perubahan
   * Jika kelembaban terlalu tinggi (>85%): kurangi 3-5% (risiko penyakit)
   * Jika kelembaban terlalu rendah (<50%): kurangi 5-8% (stres air)` : '4. Faktor cuaca: Gunakan estimasi standar (tidak ada data cuaca) - tidak ada perubahan dari langkah 3'}
5. Total produktivitas = (hasil langkah ${weatherData ? '4' : '3'}) × ${landArea} ha
6. Revenue = Total produktivitas × ${plantData.price} × 1000 rupiah/kg
7. Hari panen = ${Math.round(plantData.days * (1 - phaseMultiplier))} hari (disesuaikan dengan fase pertumbuhan)
8. Perbandingan = hitung selisih dengan hasil sebelumnya (asumsikan 5% lebih rendah jika tidak ada data historis)
9. Akurasi = ${weatherData ? '88-92%' : '85-90%'} (${weatherData ? 'lebih akurat karena menggunakan data cuaca aktual dari lokasi lahan' : 'akurasi standar tanpa data cuaca'})

WAJIB kembalikan HANYA JSON berikut (tanpa teks apapun sebelum atau sesudahnya):
{
    "productivity": <angka desimal dalam ton, contoh: 6.25>,
    "revenue": <angka bulat dalam rupiah, contoh: 31250000>,
    "harvestDays": <jumlah hari hingga panen, contoh: 45>,
    "yieldComparison": <persentase perbandingan, contoh: 8.5 atau -3.2>,
    "accuracy": <persentase akurasi 85-95, contoh: 87>
}

PENTING: 
- Hanya kembalikan JSON murni, tidak ada penjelasan
- Tidak ada markdown code blocks  
- Tidak ada teks sebelum atau sesudah JSON
- Gunakan nilai yang sudah dihitung di atas sebagai referensi
- Pastikan semua angka sudah dihitung dengan benar oleh AI`;

    try {
        // Use only gemini-2.0-flash with v1beta endpoint
        const endpoint = `https://generativelanguage.googleapis.com/${apiVersion}/${modelName}:generateContent?key=${GEMINI_API_KEY}`;
        
        try {
            console.log(`Calling Gemini API: ${modelName} with ${apiVersion} endpoint`);
            
            const response = await fetch(endpoint, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            contents: [{
                                role: 'user',
                                parts: [{
                                    text: prompt
                                }]
                            }],
                            generationConfig: {
                                temperature: 0.1,
                                topK: 1,
                                topP: 0.8,
                                maxOutputTokens: 300,
                                responseMimeType: 'application/json'
                            }
                        })
                    });

                    console.log('Response status:', response.status, response.statusText);

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                const errorMessage = errorData.error?.message || `HTTP ${response.status}`;
                console.error(`Gemini API error (${modelName}, ${apiVersion}):`, response.status, errorMessage);
                throw new Error(errorMessage);
            }

            const data = await response.json();
            console.log('Gemini raw response:', data);
            
            const candidate = data.candidates?.[0];
            if (!candidate) {
                throw new Error('AI Gemini did not return a candidate answer');
            }
            
            const responseText = extractGeminiText(candidate).trim();
            if (!responseText) {
                console.warn('Candidate data with no text payload:', candidate);
                throw new Error('AI Gemini returned an invalid response format');
            }
            
            console.log('Gemini AI Response Text:', responseText);
            
            let jsonText = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
            const firstBrace = jsonText.indexOf('{');
            if (firstBrace > 0) {
                jsonText = jsonText.substring(firstBrace);
            }
            const lastBrace = jsonText.lastIndexOf('}');
            if (lastBrace >= 0 && lastBrace < jsonText.length - 1) {
                jsonText = jsonText.substring(0, lastBrace + 1);
            }
            
            const aiResult = JSON.parse(jsonText);
            
            if (typeof aiResult.productivity === 'undefined' || 
                typeof aiResult.revenue === 'undefined' ||
                typeof aiResult.harvestDays === 'undefined') {
                throw new Error('AI Gemini did not return all required data');
            }
            
            const harvestDays = parseInt(aiResult.harvestDays) || 90;
            const harvestDate = new Date();
            harvestDate.setDate(harvestDate.getDate() + harvestDays);
            
            const result = {
                productivity: parseFloat(aiResult.productivity) || 0,
                revenue: parseFloat(aiResult.revenue) || 0,
                harvestDate: harvestDate,
                harvestDays: harvestDays, // IMPORTANT: Include harvestDays in result
                yieldComparison: parseFloat(aiResult.yieldComparison) || 0,
                accuracy: parseInt(aiResult.accuracy) || 85
            };
            
            console.log(`✓ Gemini API call succeeded with model ${modelName} (${apiVersion})`);
            console.log('Parsed AI Result:', result);
            console.log('harvestDays value:', harvestDays, 'from aiResult.harvestDays:', aiResult.harvestDays);
            return result;
        } catch (err) {
            console.error('Error calling Gemini:', err);
            const errorMessage = err?.message || 'Unknown AI error';
            
            let userMessage = `AI Gemini is not accessible: ${errorMessage}`;
            if (errorMessage.includes('not found') || errorMessage.includes('not supported')) {
                userMessage = 'AI Error: Gemini model is not available.\n\n' +
                    'Troubleshooting steps:\n' +
                    '1. Open: https://console.cloud.google.com/apis/library\n' +
                    '2. Search for "Generative Language API"\n' +
                    '3. Click and ensure status is "ENABLED"\n' +
                    '4. If not enabled, click the "ENABLE" button\n' +
                    '5. Wait 2-5 minutes after enabling\n' +
                    '6. Refresh the page and try again';
            } else if (errorMessage.includes('API key') || errorMessage.includes('authentication')) {
                userMessage = 'AI Error: Invalid API key or no access.\n\n' +
                    'Check in Google Cloud Console:\n' +
                    '1. APIs & Services > Credentials\n' +
                    '2. Click your API key\n' +
                    '3. Ensure "Generative Language API" is checked in API restrictions';
            }
            
            throw new Error(userMessage);
        }
    } catch (error) {
        console.error('Gemini API Error:', error);
        // Re-throw with user-friendly message if it's not already formatted
        if (error.message && !error.message.includes('AI Gemini')) {
            throw new Error(`AI Error: ${error.message}`);
        }
        throw error;
    }
}

// Calculate Predictions (Fallback - Local Calculation)
function calculatePredictions(formData) {
    const { plantType, landArea, growthPhase, soilType } = formData;
    
    // Base productivity data (tons/hectare)
    const baseProductivity = {
        'padi': { min: 5.5, max: 7.0, price: 5000 },
        'jagung': { min: 7.0, max: 9.0, price: 3000 },
        'kedelai': { min: 2.0, max: 3.0, price: 8000 },
        'cabe': { min: 12.0, max: 18.0, price: 25000 },
        'tomat': { min: 15.0, max: 25.0, price: 7000 },
        'bawang': { min: 10.0, max: 15.0, price: 12000 }
    };
    
    // Growth phase multipliers
    const phaseMultipliers = {
        'persemaian': 0.1,
        'vegetatif': 0.5,
        'generatif': 0.8,
        'panen': 1.0
    };
    
    // Soil type adjustments
    const soilAdjustments = {
        'lempung': 1.0,
        'berpasir': 0.8,
        'liat': 0.9,
        'gambut': 1.1
    };
    
    const plantData = baseProductivity[plantType] || baseProductivity.padi;
    const baseYield = (plantData.min + plantData.max) / 2;
    const phaseMultiplier = phaseMultipliers[growthPhase] || 1.0;
    // Default to lempung if soil type not selected
    const soilMultiplier = soilAdjustments[soilType || 'lempung'] || 1.0;
    
    // Calculate estimated productivity
    const estimatedProductivity = baseYield * landArea * phaseMultiplier * soilMultiplier;
    
    // Calculate estimated revenue
    const estimatedRevenue = estimatedProductivity * plantData.price * 1000; // Convert to IDR
    
    // Calculate harvest date (simple estimation)
    const harvestDays = calculateHarvestDays(plantType, growthPhase);
    const harvestDate = new Date();
    harvestDate.setDate(harvestDate.getDate() + harvestDays);
    
    // Calculate yield comparison
    const previousYield = baseYield * landArea * 0.95; // Assume 5% less than current
    const yieldComparison = ((estimatedProductivity - previousYield) / previousYield) * 100;
    
    return {
        productivity: estimatedProductivity,
        revenue: estimatedRevenue,
        harvestDate: harvestDate,
        yieldComparison: yieldComparison,
        accuracy: 85 // Simulated accuracy percentage
    };
}

// Calculate Harvest Days
function calculateHarvestDays(plantType, growthPhase) {
    const growthPhases = {
        'persemaian': 15,
        'vegetatif': 45,
        'generatif': 30,
        'panen': 0
    };
    
    const plantGrowth = {
        'padi': 120,
        'jagung': 100,
        'kedelai': 80,
        'cabe': 90,
        'tomat': 75,
        'bawang': 70
    };
    
    const totalDays = plantGrowth[plantType] || 90;
    const phaseDays = growthPhases[growthPhase] || 0;
    
    return Math.max(0, totalDays - phaseDays);
}

// Display Prediction Results
function displayPredictionResults(predictions) {
    const resultElement = document.getElementById('prediction-result');
    const formatNumber = (num) => new Intl.NumberFormat('en-US').format(num);
    
    // Store current prediction data globally
    const formData = {
        plantType: document.getElementById('plant-type').value,
        landArea: parseFloat(document.getElementById('land-area').value),
        growthPhase: document.getElementById('growth-phase').value,
        soilType: document.getElementById('soil-type').value
    };
    
    currentPrediction = {
        ...formData,
        ...predictions,
        createdAt: new Date()
    };
    
    // Update result values
    document.getElementById('productivity-estimate').textContent = 
        `${formatNumber(predictions.productivity.toFixed(2))} ton`;
    
    document.getElementById('revenue-estimate').textContent = 
        `Rp ${formatNumber(predictions.revenue.toFixed(0))}`;
    
    document.getElementById('harvest-estimate').textContent = 
        predictions.harvestDate.toLocaleDateString('en-US', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });
    
    const comparisonText = predictions.yieldComparison >= 0 ? 
        `+${predictions.yieldComparison.toFixed(1)}%` : 
        `${predictions.yieldComparison.toFixed(1)}%`;
    
    document.getElementById('yield-comparison').textContent = comparisonText;
    
    // Update accuracy
    document.querySelector('.result-accuracy span').textContent = 
        `Accuracy: ${predictions.accuracy}%`;
    
    // Show save button if it was hidden (for new predictions)
    const saveBtn = document.querySelector('.save-btn');
    if (saveBtn) {
        saveBtn.style.display = '';
        saveBtn.disabled = false;
    }
    
    // Show result section with animation
    resultElement.style.display = 'block';
    resultElement.scrollIntoView({ behavior: 'smooth' });
}

// Handle Save Prediction
async function handleSavePrediction(e) {
    e.preventDefault();
    
    // Check if user is authenticated
    const { getCurrentUser } = await import('./firebase-auth.js');
    const user = await getCurrentUser();
    
    if (!user) {
        showNotification('Please login first to save data', 'error');
        setTimeout(() => {
            window.location.href = 'auth.html';
        }, 2000);
        return;
    }
    
    // Check if there's a prediction to save
    if (!currentPrediction) {
        showNotification('No prediction results to save. Please calculate prediction first.', 'error');
        return;
    }
    
    const saveBtn = document.querySelector('.save-btn');
    const originalHTML = saveBtn.innerHTML;
    
    // Show loading state
    saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
    saveBtn.disabled = true;
    
    try {
        // Import save function from firebase-auth.js
        const { savePredictionToFirestore } = await import('./firebase-auth.js');
        
        // Save prediction to Firestore
        await savePredictionToFirestore(user.uid, currentPrediction);
        
        showNotification('Prediction Saved', 'success');
        
        // Hide save button after successful save
        saveBtn.style.display = 'none';
    } catch (error) {
        console.error('Error saving prediction:', error);
        showNotification('Failed to save prediction results: ' + error.message, 'error');
        
        // Restore button
        saveBtn.innerHTML = originalHTML;
        saveBtn.disabled = false;
    }
}

// Sync Handler
function handleSync() {
    const syncBtn = document.getElementById('sync-btn');
    const syncStatus = document.getElementById('sync-status');
    
    // Show loading state
    syncBtn.classList.add('fa-spin');
    syncStatus.textContent = 'Synchronizing...';
    
    // Simulate API call
    setTimeout(() => {
        syncBtn.classList.remove('fa-spin');
        syncStatus.textContent = 'Synchronized';
        
        // Update last update time
        updateDateTime();
        
        // Show success notification
        showNotification('Data successfully synchronized with AGROMETT cloud', 'success');
        
        // Reset status after 3 seconds
        setTimeout(() => {
            syncStatus.textContent = 'Synchronized';
        }, 3000);
    }, 2000);
}

// Close Weather Alert
function closeWeatherAlert() {
    const alert = document.getElementById('weather-alert');
    if (alert) {
        alert.style.display = 'none';
    }
}

// Tab Change Handler
function handleTabChange(e) {
    const targetTab = e.currentTarget.getAttribute('data-tab');
    
    // Remove active class from all tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Add active class to clicked tab button
    e.currentTarget.classList.add('active');
    
    // Hide all tab panes
    document.querySelectorAll('.tab-pane').forEach(pane => {
        pane.classList.remove('active');
    });
    
    // Show target tab pane
    const targetTabPane = document.getElementById(`${targetTab}-tab`);
    if (targetTabPane) {
        targetTabPane.classList.add('active');
    }
    
    // Handle weather tab
    if (targetTab === 'weather') {
        console.log('Weather tab clicked, loading weather data...');
        
        // Ensure weather tab pane is visible
        const weatherTabPane = document.getElementById('weather-tab');
        if (weatherTabPane) {
            weatherTabPane.style.display = 'block';
            weatherTabPane.style.visibility = 'visible';
            weatherTabPane.style.opacity = '1';
        }
        
        // Ensure harvest tab pane is hidden
        const harvestTabPane = document.getElementById('harvest-tab');
        if (harvestTabPane) {
            harvestTabPane.style.display = 'none';
            harvestTabPane.style.visibility = 'hidden';
        }
        
        // Show weather chart
        const historyChartEl = document.getElementById('historyChart');
        if (historyChartEl) {
            historyChartEl.style.display = 'block';
            historyChartEl.style.visibility = 'visible';
        }
        
        // Reload weather data
        setTimeout(() => {
            console.log('Loading weather data after tab switch...');
            loadSampleData();
            
            // Reinitialize history chart if needed
            if (historyChartEl && !window.historyChart) {
                // Initialize history chart
                const historyCtx = historyChartEl.getContext('2d');
                window.historyChart = new Chart(historyCtx, {
                    type: 'bar',
                    data: {
                        labels: ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'],
                        datasets: [{
                            label: 'Suhu Maks (°C)',
                            data: [31, 32, 30, 29, 28, 30, 31],
                            backgroundColor: 'rgba(244, 67, 54, 0.7)',
                            borderColor: '#f44336',
                            borderWidth: 1
                        }, {
                            label: 'Suhu Min (°C)',
                            data: [23, 24, 22, 21, 20, 22, 23],
                            backgroundColor: 'rgba(33, 150, 243, 0.7)',
                            borderColor: '#2196f3',
                            borderWidth: 1
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                position: 'top',
                            }
                        }
                    }
                });
            } else if (window.historyChart) {
                // Update chart if it exists
                window.historyChart.update();
            }
        }, 100);
    }
    
    // Load harvest data when harvest tab is clicked
    if (targetTab === 'harvest') {
        console.log('Harvest tab clicked, loading data...');
        
        // Ensure harvest tab pane is visible
        const harvestTabPane = document.getElementById('harvest-tab');
        if (harvestTabPane) {
            harvestTabPane.style.display = 'block';
            harvestTabPane.style.visibility = 'visible';
            harvestTabPane.style.opacity = '1';
        }
        
        // Ensure weather tab pane is hidden
        const weatherTabPane = document.getElementById('weather-tab');
        if (weatherTabPane) {
            weatherTabPane.style.display = 'none';
            weatherTabPane.style.visibility = 'hidden';
        }
        
        // Hide weather chart
        const historyChartEl = document.getElementById('historyChart');
        if (historyChartEl) {
            historyChartEl.style.display = 'none';
            historyChartEl.style.visibility = 'hidden';
        }
        
        // Ensure canvas is visible
        const yieldChartEl = document.getElementById('yieldChart');
        if (yieldChartEl) {
            yieldChartEl.style.display = 'block';
            yieldChartEl.style.visibility = 'visible';
        }
        
        // Small delay to ensure tab pane is visible before creating chart
        setTimeout(() => {
            console.log('Loading harvest history data after tab switch...');
            loadHarvestHistoryData();
            
            // If there's pending harvest data, create chart now
            if (window.pendingHarvestData) {
                console.log('Creating chart with pending harvest data');
                updateYieldChart(window.pendingHarvestData);
                window.pendingHarvestData = null;
            }
        }, 500);
    }
}

// Export Handler
function handleExport(e) {
    e.preventDefault();
    
    // Check if this is weather data export
    const weatherTableBody = document.getElementById('weather-table-body');
    if (weatherTableBody) {
        exportWeatherDataToExcel();
        return;
    }
    
    // Default behavior for other exports
    const format = e.currentTarget.textContent.includes('PDF') ? 'PDF' : 'Excel';
    showNotification(`Exporting data in ${format} format...`, 'info');
    
    // Simulate export process
    setTimeout(() => {
        showNotification(`Data successfully exported in ${format} format`, 'success');
    }, 1500);
}

// Export Weather Data to Excel with formatting
async function exportWeatherDataToExcel() {
    try {
        // Check if ExcelJS library is loaded
        if (typeof ExcelJS === 'undefined') {
            showNotification('Excel library not loaded. Please refresh the page.', 'error');
            console.error('ExcelJS library is not loaded');
            return;
        }
        
        const tableBody = document.getElementById('weather-table-body');
        if (!tableBody) {
            showNotification('Weather data table not found', 'error');
            return;
        }
        
        const rows = tableBody.querySelectorAll('tr');
        if (rows.length === 0) {
            showNotification('No weather data to export', 'warning');
            return;
        }
        
        // Get table headers with units
        const headers = ['Date', 'Temperature(°C)', 'Humidity(%)', 'Light(Lux)', 'Wind(km/h)'];
        const numColumns = headers.length; // Always 5 columns
        
        // Create workbook
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Weather Data');
        
        // Set column widths
        worksheet.columns = [
            { width: 20 }, // Tanggal
            { width: 14 }, // Suhu
            { width: 16 }, // Kelembaban
            { width: 16 }, // Cahaya
            { width: 16 }  // Angin
        ];
        
        // Add title row - create array with title and empty cells for remaining columns
        const titleRowData = ['Last 7 Days Weather Data'];
        // Fill remaining columns with empty strings to ensure only 5 columns
        for (let i = 1; i < numColumns; i++) {
            titleRowData.push('');
        }
        const titleRow = worksheet.addRow(titleRowData);
        
        // Style only the first cell (A1) - merged cells will handle the rest
        const titleCell = titleRow.getCell(1);
        titleCell.font = { 
            bold: true, 
            size: 16, 
            color: { argb: 'FFFFFFFF' } // White text for better contrast
        };
        titleCell.alignment = { 
            horizontal: 'center', 
            vertical: 'middle' 
        };
        titleCell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF2E7D32' } // Dark green background
        };
        // No border on title cell
        
        titleRow.height = 35;
        
        // Merge title cells - only 5 columns (A to E)
        worksheet.mergeCells(1, 1, 1, numColumns);
        
        // Add empty row
        worksheet.addRow([]);
        
        // Add header row
        const headerRow = worksheet.addRow(headers);
        headerRow.height = 28;
        
        // Style header cells - only first 5 columns (A3, B3, C3, D3, E3)
        // Explicitly style only columns 1 to 5
        for (let col = 1; col <= numColumns; col++) {
            const cell = headerRow.getCell(col);
            cell.font = { 
                bold: true, 
                size: 12, 
                color: { argb: 'FFFFFFFF' } // White text
            };
            cell.alignment = { 
                horizontal: 'center', 
                vertical: 'middle' 
            };
            cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FF2E7D32' } // Green background
            };
            cell.border = {
                top: { style: 'medium', color: { argb: 'FF000000' } },
                left: { style: 'medium', color: { argb: 'FF000000' } },
                bottom: { style: 'medium', color: { argb: 'FF000000' } },
                right: { style: 'medium', color: { argb: 'FF000000' } }
            };
            cell.wrapText = true;
        }
        
        // Add data rows
        rows.forEach(row => {
            const cells = row.querySelectorAll('td');
            if (cells.length > 0) {
                const rowData = [];
                cells.forEach((cell, index) => {
                    // Remove units and clean the data
                    let cellText = cell.textContent.trim();
                    // Remove common units for cleaner data
                    cellText = cellText.replace(/\s*°C\s*/g, '');
                    cellText = cellText.replace(/\s*%\s*/g, '');
                    cellText = cellText.replace(/\s*Lux\s*/g, '');
                    cellText = cellText.replace(/\s*km\/jam\s*/g, '');
                    
                    // Convert to number if it's a numeric value (except first column which is date)
                    if (index > 0) {
                        const numValue = parseFloat(cellText);
                        if (!isNaN(numValue)) {
                            rowData.push(numValue);
                        } else {
                            rowData.push(cellText);
                        }
                    } else {
                        rowData.push(cellText);
                    }
                });
                
                const dataRow = worksheet.addRow(rowData);
                dataRow.alignment = { 
                    horizontal: 'center', 
                    vertical: 'middle' 
                };
                dataRow.height = 22;
                
                // Style data cells with borders
                dataRow.eachCell((cell, colNumber) => {
                    cell.border = {
                        top: { style: 'thin', color: { argb: 'FF000000' } },
                        left: { style: 'thin', color: { argb: 'FF000000' } },
                        bottom: { style: 'thin', color: { argb: 'FF000000' } },
                        right: { style: 'thin', color: { argb: 'FF000000' } }
                    };
                    
                    // Left align date column
                    if (colNumber === 1) {
                        cell.alignment = { 
                            horizontal: 'left', 
                            vertical: 'middle',
                            wrapText: false
                        };
        } else {
                        // Center align other columns
                        cell.alignment = { 
                            horizontal: 'center', 
                            vertical: 'middle',
                            wrapText: false
                        };
                    }
                    
                    // Format numbers
                    if (colNumber > 1 && typeof cell.value === 'number') {
                        if (colNumber === 2) { // Temperature - 1 decimal
                            cell.numFmt = '0.0';
                        } else { // Others - no decimal
                            cell.numFmt = '0';
                        }
                    }
                });
            }
        });
        
        // Add empty row for spacing
        worksheet.addRow([]);
        
        // Add footer info
        const now = new Date();
        const dateStr = now.toLocaleDateString('en-US', { 
            weekday: 'long', 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric' 
        });
        const timeStr = now.toLocaleTimeString('en-US', { 
            hour: '2-digit', 
            minute: '2-digit' 
        });
        
        // Footer row 1 - Created date
        const footerRow1 = worksheet.addRow([]);
        const footerCell1 = footerRow1.getCell(1);
        footerCell1.value = 'Created on:';
        footerCell1.font = { bold: true, size: 10, color: { argb: 'FF666666' } };
        footerCell1.alignment = { horizontal: 'left', vertical: 'middle' };
        
        const footerCell1Value = footerRow1.getCell(2);
        footerCell1Value.value = dateStr + ' ' + timeStr;
        footerCell1Value.font = { size: 10, color: { argb: 'FF666666' } };
        footerCell1Value.alignment = { horizontal: 'left', vertical: 'middle' };
        
        // Footer row 2 - Source
        const footerRow2 = worksheet.addRow([]);
        const footerCell2 = footerRow2.getCell(1);
        footerCell2.value = 'Source:';
        footerCell2.font = { bold: true, size: 10, color: { argb: 'FF666666' } };
        footerCell2.alignment = { horizontal: 'left', vertical: 'middle' };
        
        const footerCell2Value = footerRow2.getCell(2);
        footerCell2Value.value = 'Agromett - Smart Farming Solution';
        footerCell2Value.font = { size: 10, color: { argb: 'FF666666' } };
        footerCell2Value.alignment = { horizontal: 'left', vertical: 'middle' };
        
        // Generate filename with date range (7 days)
        // Calculate start date (7 days ago, including today = 7 days)
        const endDate = new Date(now);
        const startDate = new Date(now);
        startDate.setDate(now.getDate() - 6); // 7 days ago (including today = 7 days)
        
        const startDay = startDate.getDate();
        const endDay = endDate.getDate();
        const month = endDate.getMonth() + 1; // Month is 0-indexed
        const year = endDate.getFullYear();
        
        // Format: Data_Cuaca_{startDay}-{endDay}_{month}_{year}
        const filename = `Weather_Data_${startDay}-${endDay}_${month}_${year}.xlsx`;
        
        // Write file
        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { 
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
        });
        
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        // Clean up
        URL.revokeObjectURL(url);
        
        showNotification('Weather data successfully exported to Excel', 'success');
        console.log('✓ Weather data exported to Excel:', filename);
        
    } catch (error) {
        console.error('Error exporting weather data:', error);
        showNotification('Failed to export weather data: ' + error.message, 'error');
    }
}

// Update Date and Time
function updateDateTime() {
    const now = new Date();
        const timeString = now.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
    
    const lastUpdateEl = document.getElementById('last-update');
    if (lastUpdateEl) {
        lastUpdateEl.textContent = `Updated: ${timeString}`;
    }
}

// Subscribe to real-time weather data from Firebase Realtime Database
let weatherUnsubscribe = null;
let lastWeatherData = null;
let lastRainStatus = null; // Track rain status for notifications

async function subscribeToRealtimeWeather() {
    try {
        const { subscribeToWeatherData } = await import('./firebase-auth.js');
        
        weatherUnsubscribe = await subscribeToWeatherData((data, error) => {
            if (error) {
                console.error('Error receiving sensor data:', error);
                // Fallback to simulated data if real-time fails
                updateWeatherDataFallback();
                return;
            }
            
            if (data) {
                console.log('Received sensor data:', JSON.stringify(data, null, 2));
                console.log('Temperature:', data.temperature, 'Humidity:', data.humidity, 'Lux:', data.lux, 'Wind:', data.wind_km_h, 'Rain:', data.rain);
                
                // Check for rain status change - only notify when changing TO "Hujan"
                if (lastRainStatus !== null && lastRainStatus !== data.rain) {
                    // Rain status changed
                    if (data.rain === 'Hujan') {
                        showRainNotification();
                    }
                }
                lastRainStatus = data.rain;
                
                // Always update display with received data
                updateWeatherDisplay(data);
                lastWeatherData = data;
                
                // Update urgent action card on AI recommendation page
                updateUrgentActionCard(data.rain);
                
                // Update AI recommendations if on inventori page with AI Rekomendasi tab active (debounce to avoid too many calls)
                const currentPage = getCurrentPage();
                if (currentPage === 'inventori.html') {
                    const aiRekTab = document.querySelector('[data-subtab="ai-rekomendasi"]');
                    if (aiRekTab && aiRekTab.classList.contains('active')) {
                        // Debounce recommendation updates (wait 2 seconds after last weather update)
                        clearTimeout(window.recommendationUpdateTimeout);
                        window.recommendationUpdateTimeout = setTimeout(() => {
                            loadAIRecommendations();
                        }, 2000);
                    }
                }
            } else {
                console.warn('No data received from sensor/last');
            }
        });
        
        console.log('Subscribed to real-time sensor data from sensor/last');
    } catch (error) {
        console.error('Error subscribing to sensor data:', error);
        // Fallback to simulated data
        updateWeatherDataFallback();
    }
}

// Update weather display with real-time data from sensor/last
function updateWeatherDisplay(weatherData) {
    // Update temperature - always try to display from temperature field
    const tempEl = document.querySelector('.temperature .weather-value');
    if (tempEl) {
        if (weatherData.temperature !== undefined && weatherData.temperature !== null) {
        const temp = parseFloat(weatherData.temperature);
            if (!isNaN(temp) && temp !== -999) {
        tempEl.textContent = `${temp.toFixed(1)}°C`;
        // Update trend (compare with last value)
        updateTrend('.temperature', lastWeatherData?.temperature, temp);
                console.log('✓ Temperature updated:', temp, '°C');
            } else {
                tempEl.textContent = '--°C';
                console.log('⚠ Temperature is invalid (-999 or NaN):', temp);
            }
        } else {
            tempEl.textContent = '--°C';
            console.log('⚠ Temperature field not found in data');
        }
    }
    
    // Update humidity - always try to display from humidity field
    const humidityEl = document.querySelector('.humidity .weather-value');
    if (humidityEl) {
        if (weatherData.humidity !== undefined && weatherData.humidity !== null) {
        const humidity = parseFloat(weatherData.humidity);
            if (!isNaN(humidity) && humidity !== -999) {
        humidityEl.textContent = `${humidity.toFixed(0)}%`;
        updateTrend('.humidity', lastWeatherData?.humidity, humidity);
                console.log('✓ Humidity updated:', humidity, '%');
            } else {
                humidityEl.textContent = '--%';
                console.log('⚠ Humidity is invalid (-999 or NaN):', humidity);
            }
        } else {
            humidityEl.textContent = '--%';
            console.log('⚠ Humidity field not found in data');
        }
    }
    
    // Update light intensity (lux)
    const lightEl = document.querySelector('.light .weather-value');
    if (lightEl && weatherData.lux !== undefined) {
        const lux = parseFloat(weatherData.lux);
        lightEl.textContent = `${lux.toFixed(1)} Lux`;
        updateTrend('.light', lastWeatherData?.lux, lux);
    }
    
    // Update wind speed (wind_km_h)
    const windEl = document.querySelector('.wind .weather-value');
    if (windEl && weatherData.wind_km_h !== undefined) {
        const wind = parseFloat(weatherData.wind_km_h);
        windEl.textContent = `${wind.toFixed(1)} km/h`;
        updateTrend('.wind', lastWeatherData?.wind_km_h, wind);
    }
    
    // Update rain status in quick-stats (first stat-card with cloud-rain icon)
    if (weatherData.rain !== undefined) {
        let rainStatus = weatherData.rain;
        
        // Translate Indonesian rain status to English
        const rainStatusMap = {
            'Tidak': 'No',
            'Hujan': 'Rain',
            'Ya': 'Yes'
        };
        
        // Map the status if it's in Indonesian
        if (rainStatusMap[rainStatus]) {
            rainStatus = rainStatusMap[rainStatus];
        }
        
        // Find the rain stat card (first stat-card)
        const statCards = document.querySelectorAll('.stat-card');
        if (statCards.length > 0) {
            const rainCard = statCards[0]; // First card is rain status
            const rainValueEl = rainCard.querySelector('.stat-value');
            const rainLabelEl = rainCard.querySelector('.stat-label');
            if (rainValueEl) {
                rainValueEl.textContent = rainStatus;
                // Add visual indicator if raining
                if (rainStatus === 'Rain' || weatherData.rain === 'Hujan') {
                    rainCard.style.border = '2px solid #2196f3';
                    rainCard.style.background = 'rgba(33, 150, 243, 0.1)';
                } else {
                    rainCard.style.border = '';
                    rainCard.style.background = '';
                }
            }
            if (rainLabelEl) {
                rainLabelEl.textContent = 'Rain Status';
            }
        }
    }
    
    // Update timestamp if available
    if (weatherData.ts !== undefined) {
        const timestamp = weatherData.ts;
        let date;
        
        // Handle different timestamp formats
        // If timestamp is less than 1e10, assume it's in seconds, otherwise milliseconds
        if (timestamp < 1e10) {
            date = new Date(timestamp * 1000); // Convert seconds to milliseconds
        } else {
            date = new Date(timestamp); // Already in milliseconds
        }
        
        // Check if date is valid
        if (!isNaN(date.getTime())) {
            const timeString = date.toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            });
            
            const lastUpdateEl = document.getElementById('last-update');
            if (lastUpdateEl) {
                lastUpdateEl.textContent = `Updated: ${timeString}`;
            }
        } else {
            // Invalid date, use current time
            updateDateTime();
        }
    } else {
    // Update last update time
    updateDateTime();
    }
    
    // Update weather details based on sensor data
    updateWeatherDetails(weatherData);
    
    // Update charts if data changed significantly
    if (lastWeatherData) {
        updateCharts();
    }
}

// Load user's most common plant type from Firestore predictions
async function loadUserPlantType() {
    try {
        // Set default first
        if (!userPlantType) {
            userPlantType = 'padi';
        }
        
        const { getCurrentUser } = await import('./firebase-auth.js');
        const user = await getCurrentUser();
        
        if (!user) {
            console.log('User not logged in, using default plant type: padi');
            userPlantType = 'padi';
            userPlantTypes = ['padi'];
            return;
        }
        
        const { getUserPredictions } = await import('./firebase-auth.js');
        const predictions = await getUserPredictions(user.uid, 100);
        
        if (predictions && predictions.length > 0) {
            // Count plant types and collect all unique types
            const plantTypeCount = {};
            const uniquePlantTypes = new Set();
            
            predictions.forEach(pred => {
                if (pred.plantType) {
                    const plantType = pred.plantType.toLowerCase();
                    plantTypeCount[plantType] = (plantTypeCount[plantType] || 0) + 1;
                    uniquePlantTypes.add(plantType);
                }
            });
            
            // Store all unique plant types
            userPlantTypes = Array.from(uniquePlantTypes);
            
            // Get most common plant type
            let maxCount = 0;
            let mostCommonPlant = 'padi'; // Default
            
            Object.keys(plantTypeCount).forEach(plantType => {
                if (plantTypeCount[plantType] > maxCount) {
                    maxCount = plantTypeCount[plantType];
                    mostCommonPlant = plantType;
                }
            });
            
            userPlantType = mostCommonPlant;
            console.log('User plant types loaded:', userPlantTypes, `(most common: ${mostCommonPlant} with ${maxCount} predictions)`);
            
            // Update humidity detail if already displayed (force update with new plant type)
            if (lastWeatherData) {
                updateWeatherDetails(lastWeatherData);
            }
        } else {
            userPlantType = 'padi'; // Default if no predictions
            userPlantTypes = ['padi'];
            console.log('No predictions found, using default plant type: padi');
        }
    } catch (error) {
        console.error('Error loading user plant type:', error);
        userPlantType = 'padi'; // Default on error
        userPlantTypes = ['padi'];
    }
}

// Get plant name in Indonesian (capitalize first letter)
function getPlantName(plantType) {
    if (!plantType) return 'padi';
    
    // Convert to lowercase for matching
    const plant = plantType.toLowerCase();
    
    // Map common plant types to Indonesian names
    const plantNames = {
        'padi': 'Padi',
        'jagung': 'Jagung',
        'kedelai': 'Kedelai',
        'cabe': 'Cabe',
        'tomat': 'Tomat',
        'bawang': 'Bawang Merah',
        'stroberi': 'Stroberi',
        'cabai': 'Cabai',
        'cabai rawit': 'Cabai Rawit',
        'bawang merah': 'Bawang Merah',
        'bawang putih': 'Bawang Putih',
        'kentang': 'Kentang',
        'wortel': 'Wortel',
        'kubis': 'Kubis',
        'brokoli': 'Brokoli',
        'selada': 'Selada',
        'bayam': 'Bayam',
        'kangkung': 'Kangkung',
        'sawi': 'Sawi',
        'mentimun': 'Mentimun',
        'terong': 'Terong',
        'kacang panjang': 'Kacang Panjang',
        'kacang hijau': 'Kacang Hijau',
        'kacang tanah': 'Kacang Tanah'
    };
    
    // Check if plant type exists in mapping
    if (plantNames[plant]) {
        return plantNames[plant];
    }
    
    // If not found, capitalize first letter of each word
    return plantType.split(' ').map(word => 
        word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    ).join(' ');
}

// Get optimal humidity range for a plant
function getPlantOptimalHumidity(plantType) {
    if (!plantType) return null;
    
    const plant = plantType.toLowerCase();
    
    // Optimal humidity ranges for different plants (min, max)
    const humidityRanges = {
        'stroberi': { min: 60, max: 75 },
        'padi': { min: 70, max: 85 },
        'jagung': { min: 50, max: 70 },
        'kedelai': { min: 50, max: 70 },
        'cabe': { min: 50, max: 70 },
        'cabai': { min: 50, max: 70 },
        'cabai rawit': { min: 50, max: 70 },
        'tomat': { min: 60, max: 80 },
        'bawang': { min: 60, max: 70 },
        'bawang merah': { min: 60, max: 70 },
        'bawang putih': { min: 60, max: 70 },
        'kentang': { min: 70, max: 85 },
        'wortel': { min: 60, max: 75 },
        'kubis': { min: 70, max: 85 },
        'brokoli': { min: 70, max: 85 },
        'selada': { min: 70, max: 85 },
        'bayam': { min: 70, max: 85 },
        'kangkung': { min: 70, max: 85 },
        'sawi': { min: 70, max: 85 },
        'mentimun': { min: 60, max: 75 },
        'terong': { min: 60, max: 75 },
        'kacang panjang': { min: 60, max: 75 },
        'kacang hijau': { min: 50, max: 70 },
        'kacang tanah': { min: 50, max: 70 }
    };
    
    return humidityRanges[plant] || null;
}

// Get all plants that are optimal at a given humidity level
function getOptimalPlantsForHumidity(humidity, userPlantTypes = []) {
    const optimalPlants = [];
    
    // Ensure userPlantTypes is an array
    if (!Array.isArray(userPlantTypes)) {
        userPlantTypes = [];
    }
    
    // All plants with their optimal ranges
    const allPlants = {
        'stroberi': { min: 60, max: 75, name: 'Stroberi' },
        'padi': { min: 70, max: 85, name: 'Padi' },
        'jagung': { min: 50, max: 70, name: 'Jagung' },
        'kedelai': { min: 50, max: 70, name: 'Kedelai' },
        'cabe': { min: 50, max: 70, name: 'Cabe' },
        'cabai': { min: 50, max: 70, name: 'Cabai' },
        'tomat': { min: 60, max: 80, name: 'Tomat' },
        'bawang merah': { min: 60, max: 70, name: 'Bawang Merah' },
        'bawang': { min: 60, max: 70, name: 'Bawang Merah' },
        'kentang': { min: 70, max: 85, name: 'Kentang' },
        'wortel': { min: 60, max: 75, name: 'Wortel' },
        'kubis': { min: 70, max: 85, name: 'Kubis' },
        'brokoli': { min: 70, max: 85, name: 'Brokoli' },
        'selada': { min: 70, max: 85, name: 'Selada' },
        'bayam': { min: 70, max: 85, name: 'Bayam' },
        'mentimun': { min: 60, max: 75, name: 'Mentimun' },
        'terong': { min: 60, max: 75, name: 'Terong' }
    };
    
    // First, check if any user plant is optimal
    for (const userPlant of userPlantTypes) {
        if (!userPlant) continue;
        const plantKey = userPlant.toLowerCase();
        const plantData = allPlants[plantKey];
        if (plantData && humidity >= plantData.min && humidity <= plantData.max) {
            optimalPlants.push({ name: plantData.name, isUserPlant: true });
        }
    }
    
    // If no user plant is optimal, find other optimal plants
    if (optimalPlants.length === 0) {
        for (const [plantKey, plantData] of Object.entries(allPlants)) {
            // Skip if it's already in user plants
            if (userPlantTypes.some(up => up && up.toLowerCase() === plantKey)) {
                continue;
            }
            
            if (humidity >= plantData.min && humidity <= plantData.max) {
                optimalPlants.push({ name: plantData.name, isUserPlant: false });
            }
        }
    }
    
    return optimalPlants;
}

// Update weather details based on sensor values
function updateWeatherDetails(weatherData) {
    // Update temperature detail
    if (weatherData.temperature !== undefined && weatherData.temperature !== -999) {
        const temp = parseFloat(weatherData.temperature);
        if (!isNaN(temp)) {
            const tempDetailEl = document.querySelector('.temperature .weather-detail');
            if (tempDetailEl) {
                let detailText = '';
                if (temp < 20) {
                    detailText = 'Cold Temperature';
                } else if (temp < 25) {
                    detailText = 'Cool Temperature';
                } else if (temp < 30) {
                    detailText = 'Normal Temperature';
                } else if (temp < 35) {
                    detailText = 'Hot Temperature';
                } else {
                    detailText = 'Too Hot';
                }
                tempDetailEl.textContent = detailText;
            }
        }
    }
    
    // Update humidity detail
    if (weatherData.humidity !== undefined && weatherData.humidity !== -999) {
        const humidity = parseFloat(weatherData.humidity);
        if (!isNaN(humidity)) {
            const humidityDetailEl = document.querySelector('.humidity .weather-detail');
            if (humidityDetailEl) {
                let detailText = '';
                
                if (humidity < 30) {
                    detailText = 'Very Dry';
                } else if (humidity < 50) {
                    detailText = 'Dry';
                } else if (humidity >= 50 && humidity <= 85) {
                    // Check for optimal plants in this humidity range
                    const optimalPlants = getOptimalPlantsForHumidity(humidity, userPlantTypes);
                    
                    if (optimalPlants.length > 0) {
                        // Use the first optimal plant (prioritize user's plants)
                        const optimalPlant = optimalPlants[0];
                        detailText = `Optimal for ${optimalPlant.name}`;
                    } else {
                        // If no specific plant is optimal, use generic message
                        detailText = 'Optimal humidity';
                    }
                } else if (humidity < 90) {
                    detailText = 'Humid';
                } else {
                    detailText = 'Very Humid';
                }
                
                humidityDetailEl.textContent = detailText;
            }
        }
    }
    
    // Update light detail
    if (weatherData.lux !== undefined) {
        const lux = parseFloat(weatherData.lux);
        if (!isNaN(lux)) {
            const lightDetailEl = document.querySelector('.light .weather-detail');
            if (lightDetailEl) {
                let detailText = '';
                if (lux < 100) {
                    detailText = 'Very Dark';
                } else if (lux < 500) {
                    detailText = 'Dark';
                } else if (lux < 1000) {
                    detailText = 'Dim';
                } else if (lux < 2000) {
                    detailText = 'Fairly bright';
                } else if (lux < 5000) {
                    detailText = 'Bright';
                } else {
                    detailText = 'Very Bright';
                }
                lightDetailEl.textContent = detailText;
            }
        }
    }
    
    // Update wind detail
    if (weatherData.wind_km_h !== undefined) {
        const wind = parseFloat(weatherData.wind_km_h);
        if (!isNaN(wind)) {
            const windDetailEl = document.querySelector('.wind .weather-detail');
            if (windDetailEl) {
                let detailText = '';
                if (wind < 5) {
                    detailText = 'Fairly calm';
                } else if (wind < 15) {
                    detailText = 'Moderate wind';
                } else if (wind < 25) {
                    detailText = 'Strong wind';
                } else if (wind < 40) {
                    detailText = 'Very strong wind';
                } else {
                    detailText = 'Dangerous wind';
                }
                windDetailEl.textContent = detailText;
            }
        }
    }
}

// Update trend indicator
function updateTrend(selector, oldValue, newValue) {
    if (oldValue === undefined || oldValue === null) return;
    
    const trendEl = document.querySelector(`${selector} .weather-trend`);
    if (!trendEl) return;
    
    const diff = newValue - oldValue;
    const isUp = diff > 0.1;
    const isDown = diff < -0.1;
    
    if (isUp) {
        trendEl.className = 'weather-trend up';
        trendEl.innerHTML = `<i class="fas fa-arrow-up"></i><span>${Math.abs(diff).toFixed(1)}</span>`;
    } else if (isDown) {
        trendEl.className = 'weather-trend down';
        trendEl.innerHTML = `<i class="fas fa-arrow-down"></i><span>${Math.abs(diff).toFixed(1)}</span>`;
    } else {
        trendEl.className = 'weather-trend stable';
        trendEl.innerHTML = `<i class="fas fa-minus"></i><span>0</span>`;
    }
}

// Show rain notification when rain status changes to "Hujan"
function showRainNotification() {
    // Create a prominent rain notification
    const notification = document.createElement('div');
    notification.className = 'rain-notification';
    notification.innerHTML = `
        <div class="rain-notification-content">
            <div class="rain-notification-icon">
                <i class="fas fa-cloud-rain"></i>
            </div>
            <div class="rain-notification-text">
                <strong>Warning: Rain Detected!</strong>
                <p>Sensor detected rain condition. Take immediate preventive action for your plants.</p>
            </div>
            <button class="rain-notification-close" onclick="this.parentElement.parentElement.remove()">
                <i class="fas fa-times"></i>
            </button>
        </div>
    `;
    
    // Add styles
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        background: linear-gradient(135deg, #2196f3 0%, #1976d2 100%);
        color: white;
        padding: 20px 25px;
        border-radius: 12px;
        box-shadow: 0 8px 24px rgba(33, 150, 243, 0.4);
        z-index: 10001;
        max-width: 500px;
        width: 90%;
        animation: slideDown 0.5s ease-out;
        border: 2px solid rgba(255, 255, 255, 0.3);
    `;
    
    // Add notification styles if not already added
    if (!document.getElementById('rain-notification-styles')) {
        const styleSheet = document.createElement('style');
        styleSheet.id = 'rain-notification-styles';
        styleSheet.textContent = `
            .rain-notification-content {
                display: flex;
                align-items: center;
                gap: 15px;
            }
            .rain-notification-icon {
                font-size: 32px;
                animation: bounce 2s infinite;
            }
            .rain-notification-text {
                flex: 1;
            }
            .rain-notification-text strong {
                display: block;
                font-size: 18px;
                margin-bottom: 5px;
            }
            .rain-notification-text p {
                margin: 0;
                font-size: 14px;
                opacity: 0.95;
            }
            .rain-notification-close {
                background: rgba(255, 255, 255, 0.2);
                border: none;
                color: white;
                width: 32px;
                height: 32px;
                border-radius: 50%;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: background 0.3s;
            }
            .rain-notification-close:hover {
                background: rgba(255, 255, 255, 0.3);
            }
            @keyframes slideDown {
                from { transform: translateX(-50%) translateY(-100%); opacity: 0; }
                to { transform: translateX(-50%) translateY(0); opacity: 1; }
            }
            @keyframes bounce {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(-10px); }
            }
        `;
        document.head.appendChild(styleSheet);
    }
    
    document.body.appendChild(notification);
    
    // Auto-remove after 10 seconds
    setTimeout(() => {
        if (document.body.contains(notification)) {
            notification.style.animation = 'slideUp 0.5s ease-in forwards';
            setTimeout(() => {
                if (document.body.contains(notification)) {
                    document.body.removeChild(notification);
                }
            }, 500);
        }
    }, 10000);
    
    // Also show browser notification if permission granted
    if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Rain Warning - Agromett', {
            body: 'Sensor detected rain condition. Take immediate preventive action for your plants.',
            icon: 'images/logo1x1.png',
            tag: 'rain-alert'
        });
    } else if ('Notification' in window && Notification.permission !== 'denied') {
        // Request permission for future notifications
        Notification.requestPermission();
    }
}

// Fallback function for simulated data (if real-time fails)
function updateWeatherDataFallback() {
    // Simulate data update from AGROMETT station
    const temperature = 25 + Math.random() * 8; // 25-33°C
    const humidity = 60 + Math.random() * 30; // 60-90%
    const light = 500 + Math.random() * 1000; // 500-1500 Lux
    const wind = 5 + Math.random() * 15; // 5-20 km/h
    
    const fallbackData = {
        temperature: temperature,
        humidity: humidity,
        light: light,
        wind: wind
    };
    
    updateWeatherDisplay(fallbackData);
}

// Update Weather Data (kept for backward compatibility)
function updateWeatherData() {
    // This function is kept but now uses real-time subscription
    // If subscription is not active, use fallback
    if (!weatherUnsubscribe) {
        updateWeatherDataFallback();
    }
}

// Initialize Charts
function initializeCharts() {
    // Weather Chart (only if element exists)
    const weatherChartEl = document.getElementById('weatherChart');
    if (weatherChartEl) {
        const weatherCtx = weatherChartEl.getContext('2d');
        window.weatherChart = new Chart(weatherCtx, {
        type: 'line',
        data: {
            labels: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'],
            datasets: [{
                label: 'Temperature (°C)',
                data: [24, 26, 28, 30, 29, 27, 25],
                borderColor: '#f44336',
                backgroundColor: 'rgba(244, 67, 54, 0.1)',
                borderWidth: 2,
                tension: 0.4,
                fill: true
            }, {
                label: 'Humidity (%)',
                data: [85, 80, 75, 70, 72, 78, 82],
                borderColor: '#2196f3',
                backgroundColor: 'rgba(33, 150, 243, 0.1)',
                borderWidth: 2,
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            aspectRatio: 2,
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                y: {
                    beginAtZero: false,
                    grid: {
                        color: 'rgba(0,0,0,0.1)'
                    }
                },
                x: {
                    grid: {
                        display: false
                    }
                }
            }
        }
    });
    }
    
    // History Chart (only if element exists)
    const historyChartEl = document.getElementById('historyChart');
    if (historyChartEl) {
        const historyCtx = historyChartEl.getContext('2d');
        window.historyChart = new Chart(historyCtx, {
        type: 'bar',
        data: {
            labels: ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'],
            datasets: [{
                label: 'Suhu Maks (°C)',
                data: [31, 32, 30, 29, 28, 30, 31],
                backgroundColor: 'rgba(244, 67, 54, 0.7)',
                borderColor: '#f44336',
                borderWidth: 1
            }, {
                label: 'Suhu Min (°C)',
                data: [23, 24, 22, 21, 20, 22, 23],
                backgroundColor: 'rgba(33, 150, 243, 0.7)',
                borderColor: '#2196f3',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                }
            }
        }
    });
    }
    
    // Yield Chart will be initialized in updateYieldChart when data is loaded
    // Don't initialize here to avoid empty chart
}

// Update Charts
function updateCharts() {
    // Simulate data updates
    if (window.weatherChart) {
        const newData = Array.from({length: 7}, () => Math.random() * 10 + 20);
        window.weatherChart.data.datasets[0].data = newData;
        window.weatherChart.update();
    }
}

// Update History Charts
function updateHistoryCharts() {
    // This would typically fetch real historical data
    if (window.historyChart && window.yieldChart) {
        window.historyChart.update();
        window.yieldChart.update();
    }
}

// Load Sample Data
function loadSampleData() {
    // Sample weather data for table
    const sampleWeatherData = [
        { date: '2024-01-15', temp: 28, humidity: 75, light: 850, wind: 12 },
        { date: '2024-01-14', temp: 27, humidity: 80, light: 720, wind: 10 },
        { date: '2024-01-13', temp: 29, humidity: 70, light: 920, wind: 15 },
        { date: '2024-01-12', temp: 26, humidity: 85, light: 680, wind: 8 },
        { date: '2024-01-11', temp: 30, humidity: 65, light: 950, wind: 18 },
        { date: '2024-01-10', temp: 28, humidity: 78, light: 810, wind: 11 },
        { date: '2024-01-09', temp: 27, humidity: 82, light: 750, wind: 9 }
    ];
    
    // Populate weather table (only if element exists)
    const tableBody = document.getElementById('weather-table-body');
    if (tableBody) {
        tableBody.innerHTML = sampleWeatherData.map(day => `
            <tr>
                <td>${new Date(day.date).toLocaleDateString('en-US')}</td>
                <td>${day.temp}°C</td>
                <td>${day.humidity}%</td>
                <td>${day.light} Lux</td>
                <td>${day.wind} km/h</td>
            </tr>
        `).join('');
    }
}

// Show Notification
function showNotification(message, type = 'info') {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.innerHTML = `
        <div class="notification-content">
            <i class="fas fa-${getNotificationIcon(type)}"></i>
            <span>${message}</span>
        </div>
    `;
    
    // Add styles
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${getNotificationColor(type)};
        color: white;
        padding: 15px 20px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        z-index: 10000;
        max-width: 300px;
        animation: slideInRight 0.3s ease-out;
    `;
    
    document.body.appendChild(notification);
    
    // Remove after delay (longer for errors)
    const delay = type === 'error' ? 5000 : 3000;
    setTimeout(() => {
        notification.style.animation = 'slideOutRight 0.3s ease-in';
        setTimeout(() => {
            if (document.body.contains(notification)) {
                document.body.removeChild(notification);
            }
        }, 300);
    }, delay);
}

// Get Notification Icon
function getNotificationIcon(type) {
    const icons = {
        'success': 'check-circle',
        'error': 'exclamation-circle',
        'warning': 'exclamation-triangle',
        'info': 'info-circle'
    };
    return icons[type] || 'info-circle';
}

// Get Notification Color
function getNotificationColor(type) {
    const colors = {
        'success': '#4caf50',
        'error': '#f44336',
        'warning': '#ff9800',
        'info': '#2196f3'
    };
    return colors[type] || '#2196f3';
}

// Add CSS for notifications
const notificationStyles = `
@keyframes slideInRight {
    from { transform: translateX(100%); opacity: 0; }
    to { transform: translateX(0); opacity: 1; }
}

@keyframes slideOutRight {
    from { transform: translateX(0); opacity: 1; }
    to { transform: translateX(100%); opacity: 0; }
}
`;

const styleSheet = document.createElement('style');
styleSheet.textContent = notificationStyles;
document.head.appendChild(styleSheet);

// Handle Top Navigation Tab Change (Dashboard/Riwayat or Input Data / Prediksi)
function handleTopNavTabChange(e) {
    const targetTab = e.currentTarget.getAttribute('data-tab');
    
    // Remove active class from all top nav tabs
    document.querySelectorAll('.top-nav-tab').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Add active class to clicked tab
    e.currentTarget.classList.add('active');
    
    // Hide all sections
    document.querySelectorAll('.section').forEach(section => {
        section.classList.remove('active');
    });
    
    // Handle Dashboard page tabs (Dashboard/Riwayat)
    if (targetTab === 'dashboard') {
        document.getElementById('dashboard-section')?.classList.add('active');
    } else if (targetTab === 'riwayat') {
        document.getElementById('riwayat-section')?.classList.add('active');
        // Load history data when switching to riwayat tab
        setTimeout(() => {
            loadSampleData();
            const harvestTabPane = document.getElementById('harvest-tab');
            if (harvestTabPane && harvestTabPane.classList.contains('active')) {
                loadHarvestHistoryData();
            }
        }, 100);
    }
    // Handle Input Data page tabs (deprecated, now handled by sub-nav)
    else if (targetTab === 'input-data') {
        document.getElementById('input-data-section')?.classList.add('active');
    } else if (targetTab === 'prediction') {
        document.getElementById('prediction-section')?.classList.add('active');
    }
}

// Handle Sub Navigation Tab Change (Inventory / AI Rekomendasi)
function handleSubNavTabChange(e) {
    const targetSubTab = e.currentTarget.getAttribute('data-subtab');
    
    // Remove active class from all sub nav tabs
    document.querySelectorAll('.sub-nav-tab').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Add active class to clicked tab
    e.currentTarget.classList.add('active');
    
    // Hide all form panes
    document.querySelectorAll('.form-pane').forEach(pane => {
        pane.classList.remove('active');
    });
    
    // Show target form pane
    if (targetSubTab === 'inventory') {
        document.getElementById('inventory-form')?.classList.add('active');
    } else if (targetSubTab === 'ai-rekomendasi') {
        document.getElementById('ai-rekomendasi-form')?.classList.add('active');
        // Load AI recommendations when switching to AI Rekomendasi tab
        setTimeout(() => {
            subscribeToRealtimeWeather();
            setupUrgentActionCard();
            loadAIRecommendations();
        }, 100);
    } else if (targetSubTab === 'harvest') {
        document.getElementById('harvest-form')?.classList.add('active');
    }
}

// Initialize harvest date inputs (populate days and years)
function initializeHarvestDateInputs() {
    const daySelect = document.getElementById('harvest-day');
    const yearSelect = document.getElementById('harvest-year');
    
    if (daySelect) {
        // Populate days (1-31)
        for (let i = 1; i <= 31; i++) {
            const option = document.createElement('option');
            option.value = i;
            option.textContent = i;
            daySelect.appendChild(option);
        }
    }
    
    if (yearSelect) {
        // Populate years (current year - 5 to current year + 1)
        const currentYear = new Date().getFullYear();
        for (let i = currentYear - 5; i <= currentYear + 1; i++) {
            const option = document.createElement('option');
            option.value = i;
            option.textContent = i;
            if (i === currentYear) {
                option.selected = true;
            }
            yearSelect.appendChild(option);
        }
    }
}

// Handle Inventory Form Submission
async function handleInventorySubmission(e) {
    e.preventDefault();
    
    // Check if user is authenticated
    const { getCurrentUser } = await import('./firebase-auth.js');
    const user = await getCurrentUser();
    
    if (!user) {
        showNotification('Please login first to save data', 'error');
        setTimeout(() => {
            window.location.href = 'auth.html';
        }, 2000);
        return;
    }
    
    const plantType = document.getElementById('seed-plant-type').value.trim();
    const seedType = document.getElementById('seed-type')?.value.trim() || '';
    const quantity = parseFloat(document.getElementById('seed-quantity').value);
    const growthPhase = document.getElementById('growth-phase').value;
    
    if (!plantType || !quantity || quantity <= 0 || !growthPhase) {
        showNotification('Please complete all fields correctly', 'error');
        return;
    }
    
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const originalHTML = submitBtn.innerHTML;
    
    // Show loading state
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';
    submitBtn.disabled = true;
    
    try {
        const { saveInventoryToFirestore } = await import('./firebase-auth.js');
        
        await saveInventoryToFirestore(user.uid, {
            plantType: plantType,
            seedType: seedType || plantType, // Use seedType if provided, otherwise use plantType
            quantity: quantity,
            growthPhase: growthPhase
        });
        
        showNotification('Inventory saved successfully', 'success');
        
        // Reset form
        e.target.reset();
        
        // Reload inventory data
        loadInventoryData();
    } catch (error) {
        console.error('Error saving inventory:', error);
        showNotification('Failed to save inventory: ' + error.message, 'error');
    } finally {
        submitBtn.innerHTML = originalHTML;
        submitBtn.disabled = false;
    }
}

// Handle Harvest Form Submission
async function handleHarvestSubmission(e) {
    e.preventDefault();
    
    // Check if user is authenticated
    const { getCurrentUser } = await import('./firebase-auth.js');
    const user = await getCurrentUser();
    
    if (!user) {
        showNotification('Please login first to save data', 'error');
        setTimeout(() => {
            window.location.href = 'auth.html';
        }, 2000);
        return;
    }
    
    const plantType = document.getElementById('harvest-plant-type').value.trim();
    const day = parseInt(document.getElementById('harvest-day').value);
    const month = parseInt(document.getElementById('harvest-month').value);
    const year = parseInt(document.getElementById('harvest-year').value);
    const yieldValue = parseFloat(document.getElementById('harvest-yield').value);
    
    if (!plantType || !day || !month || !year || !yieldValue || yieldValue <= 0) {
        showNotification('Please complete all fields correctly', 'error');
        return;
    }
    
    // Create date object
    const harvestDate = new Date(year, month - 1, day);
    
    if (isNaN(harvestDate.getTime())) {
        showNotification('Invalid date', 'error');
        return;
    }
    
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const originalHTML = submitBtn.innerHTML;
    
    // Show loading state
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';
    submitBtn.disabled = true;
    
    try {
        const { saveHarvestToFirestore } = await import('./firebase-auth.js');
        
        await saveHarvestToFirestore(user.uid, {
            plantType: plantType,
            harvestDate: harvestDate,
            yield: yieldValue
        });
        
        showNotification('Harvest result saved successfully', 'success');
        
        // Reset form
        e.target.reset();
        initializeHarvestDateInputs(); // Reinitialize date inputs
        
        // Reload harvest data
        loadHarvestData();
    } catch (error) {
        console.error('Error saving harvest:', error);
        showNotification('Failed to save harvest result: ' + error.message, 'error');
    } finally {
        submitBtn.innerHTML = originalHTML;
        submitBtn.disabled = false;
    }
}

// Load and display inventory data
async function loadInventoryData() {
    try {
        const { getCurrentUser } = await import('./firebase-auth.js');
        const user = await getCurrentUser();
        
        if (!user) {
            return;
        }
        
        const { getUserInventory } = await import('./firebase-auth.js');
        const inventory = await getUserInventory(user.uid);
        
        const inventoryItemsEl = document.getElementById('inventory-items');
        if (!inventoryItemsEl) return;
        
        if (inventory.length === 0) {
            inventoryItemsEl.innerHTML = '<p style="text-align: center; color: var(--gray); padding: 20px;">No inventory data available</p>';
            return;
        }
        
        // Group by plant type and sum quantities
        const groupedInventory = {};
        inventory.forEach(item => {
            const plantType = item.plantType;
            if (groupedInventory[plantType]) {
                groupedInventory[plantType] += item.quantity;
            } else {
                groupedInventory[plantType] = item.quantity;
            }
        });
        
        // Group by plant type, seed type, and growth phase
        const detailedInventory = {};
        inventory.forEach(item => {
            const key = `${item.plantType || 'Unknown'}_${item.seedType || item.plantType || 'Unknown'}_${item.growthPhase || 'N/A'}`;
            if (detailedInventory[key]) {
                detailedInventory[key].quantity += item.quantity;
            } else {
                detailedInventory[key] = {
                    plantType: item.plantType || 'Unknown',
                    seedType: item.seedType || item.plantType || 'Unknown',
                    growthPhase: item.growthPhase || 'N/A',
                    quantity: item.quantity
                };
            }
        });
        
        // Display detailed inventory
        inventoryItemsEl.innerHTML = Object.values(detailedInventory).map(item => `
            <div class="inventory-item">
                <div class="inventory-item-icon">
                    <i class="fas fa-seedling"></i>
                </div>
                <div class="inventory-item-content">
                    <div class="inventory-item-name">${item.plantType}</div>
                    <div class="inventory-item-details">
                        <span>Type: ${item.seedType}</span>
                        <span>•</span>
                        <span>Phase: ${item.growthPhase}</span>
                    </div>
                    <div class="inventory-item-quantity">${item.quantity} seeds</div>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error loading inventory:', error);
    }
}

// Load and display harvest data
async function loadHarvestData() {
    try {
        const { getCurrentUser } = await import('./firebase-auth.js');
        const user = await getCurrentUser();
        
        if (!user) {
            return;
        }
        
        const { getUserHarvests } = await import('./firebase-auth.js');
        const harvests = await getUserHarvests(user.uid);
        
        const harvestItemsEl = document.getElementById('harvest-items');
        if (!harvestItemsEl) return;
        
        if (harvests.length === 0) {
            harvestItemsEl.innerHTML = '<p style="text-align: center; color: var(--gray); padding: 20px;">Belum ada data hasil panen</p>';
            return;
        }
        
        // Display harvests
        harvestItemsEl.innerHTML = harvests.map(harvest => {
            const harvestDate = harvest.harvestDate;
            const dateStr = harvestDate ? harvestDate.toLocaleDateString('en-US', {
                day: 'numeric',
                month: 'long',
                year: 'numeric'
            }) : 'Date not available';
            
            return `
                <div class="harvest-item">
                    <div class="harvest-item-icon">
                        <i class="fas fa-wheat-awn"></i>
                    </div>
                    <div class="harvest-item-content">
                        <div class="harvest-item-plant">${harvest.plantType}</div>
                        <div class="harvest-item-date">${dateStr}</div>
                        <div class="harvest-item-yield">${harvest.yield} ton/ha</div>
                    </div>
                </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading harvests:', error);
    }
}

// Load and display harvest history data for riwayat page
async function loadHarvestHistoryData() {
    try {
        console.log('=== Loading harvest history data ===');
        const { getCurrentUser } = await import('./firebase-auth.js');
        const user = await getCurrentUser();
        
        if (!user) {
            console.warn('User not logged in, cannot load harvest history');
            showEmptyHarvestState();
            showNotification('Please login first to view harvest history', 'warning');
            return;
        }
        
        console.log('User authenticated - UID:', user.uid);
        console.log('Fetching harvests from: users/' + user.uid + '/harvests');
        
        const { getUserHarvests } = await import('./firebase-auth.js');
        const harvests = await getUserHarvests(user.uid, 200); // Get more data for history
        
        console.log('Raw harvests from Firestore:', harvests);
        console.log('Number of harvests retrieved:', harvests?.length || 0);
        
        if (harvests && harvests.length > 0) {
            console.log('Processing harvests data...');
            
            // Process harvest dates to ensure they are Date objects
            const processedHarvests = harvests.map((harvest, index) => {
                let harvestDate = harvest.harvestDate;
                
                // Convert to Date if it's not already
                if (harvestDate && !(harvestDate instanceof Date)) {
                    if (harvestDate.toDate && typeof harvestDate.toDate === 'function') {
                        // Firestore Timestamp
                        harvestDate = harvestDate.toDate();
                    } else if (typeof harvestDate === 'string') {
                        harvestDate = new Date(harvestDate);
                    } else if (harvestDate.seconds) {
                        // Firestore Timestamp object
                        harvestDate = new Date(harvestDate.seconds * 1000);
                    } else if (typeof harvestDate === 'number') {
                        harvestDate = new Date(harvestDate);
                    }
                }
                
                const processed = {
                    id: harvest.id,
                    plantType: harvest.plantType || '',
                    yield: parseFloat(harvest.yield) || 0,
                    harvestDate: harvestDate,
                    createdAt: harvest.createdAt,
                    updatedAt: harvest.updatedAt
                };
                
                console.log(`Harvest ${index + 1}:`, {
                    id: processed.id,
                    plantType: processed.plantType,
                    yield: processed.yield,
                    harvestDate: processed.harvestDate,
                    isValidDate: processed.harvestDate && !isNaN(processed.harvestDate.getTime())
                });
                
                return processed;
            }).filter(h => {
                const isValid = h.harvestDate && !isNaN(h.harvestDate.getTime());
                if (!isValid) {
                    console.warn('Filtered out invalid harvest:', h);
                }
                return isValid;
            });
            
            console.log('Valid processed harvests:', processedHarvests.length);
            console.log('Processed harvests data:', processedHarvests);
            
            if (processedHarvests.length > 0) {
                console.log('Updating UI with harvest data...');
                // Update comparison stats
                updateHarvestComparisonStats(processedHarvests);
                
                // Update yield chart
                updateYieldChart(processedHarvests);
                
                // Update harvest table
                updateHarvestTable(processedHarvests);
                
                console.log('✓ Harvest history data loaded successfully');
            } else {
                console.warn('No valid harvest dates found after processing');
                showEmptyHarvestState();
                showNotification('Invalid harvest data or date not available', 'warning');
            }
        } else {
            console.warn('No harvests found in Firestore for user:', user.uid);
            showEmptyHarvestState();
            showNotification('Belum ada data hasil panen. Silakan input data hasil panen terlebih dahulu.', 'info');
        }
    } catch (error) {
        console.error('Error loading harvest history:', error);
        console.error('Error details:', {
            message: error.message,
            stack: error.stack
        });
        showEmptyHarvestState();
        showNotification('Gagal memuat data hasil panen: ' + error.message, 'error');
    }
}

// Update harvest comparison statistics
function updateHarvestComparisonStats(harvests) {
    const currentDate = new Date();
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth(); // 0-11
    
    // Determine current season (assuming 2 seasons per year: Jan-Jun, Jul-Dec)
    const currentSeason = currentMonth < 6 ? 1 : 2; // Season 1: Jan-Jun, Season 2: Jul-Dec
    const lastSeason = currentSeason === 1 ? { year: currentYear - 1, season: 2 } : { year: currentYear, season: 1 };
    
    // Filter harvests by season
    const currentSeasonHarvests = harvests.filter(h => {
        if (!h.harvestDate) return false;
        const harvestDate = h.harvestDate;
        const harvestYear = harvestDate.getFullYear();
        const harvestMonth = harvestDate.getMonth();
        const harvestSeason = harvestMonth < 6 ? 1 : 2;
        return harvestYear === currentYear && harvestSeason === currentSeason;
    });
    
    const lastSeasonHarvests = harvests.filter(h => {
        if (!h.harvestDate) return false;
        const harvestDate = h.harvestDate;
        const harvestYear = harvestDate.getFullYear();
        const harvestMonth = harvestDate.getMonth();
        const harvestSeason = harvestMonth < 6 ? 1 : 2;
        return harvestYear === lastSeason.year && harvestSeason === lastSeason.season;
    });
    
    // Calculate average yield
    const currentAvg = currentSeasonHarvests.length > 0
        ? currentSeasonHarvests.reduce((sum, h) => sum + (h.yield || 0), 0) / currentSeasonHarvests.length
        : 0;
    
    const lastAvg = lastSeasonHarvests.length > 0
        ? lastSeasonHarvests.reduce((sum, h) => sum + (h.yield || 0), 0) / lastSeasonHarvests.length
        : 0;
    
    // Update UI
    const currentYieldEl = document.getElementById('current-season-yield');
    const lastYieldEl = document.getElementById('last-season-yield');
    const currentTrendEl = document.getElementById('current-season-trend');
    const lastTrendEl = document.getElementById('last-season-trend');
    
    if (currentYieldEl) {
        currentYieldEl.textContent = currentAvg > 0 ? `${currentAvg.toFixed(2)} ton/ha` : '- ton/ha';
    }
    
    if (lastYieldEl) {
        lastYieldEl.textContent = lastAvg > 0 ? `${lastAvg.toFixed(2)} ton/ha` : '- ton/ha';
    }
    
    // Calculate trend
    if (currentTrendEl && lastTrendEl) {
        if (lastAvg > 0 && currentAvg > 0) {
            const trend = ((currentAvg - lastAvg) / lastAvg) * 100;
            const trendAbs = Math.abs(trend).toFixed(1);
            
            if (trend > 0) {
                currentTrendEl.textContent = `+${trendAbs}%`;
                currentTrendEl.className = 'comparison-trend up';
            } else if (trend < 0) {
                currentTrendEl.textContent = `-${trendAbs}%`;
                currentTrendEl.className = 'comparison-trend down';
            } else {
                currentTrendEl.textContent = '0%';
                currentTrendEl.className = 'comparison-trend stable';
            }
        } else {
            currentTrendEl.textContent = '-';
            currentTrendEl.className = 'comparison-trend';
        }
        
        lastTrendEl.textContent = '-';
        lastTrendEl.className = 'comparison-trend';
    }
}

// Update yield chart with real data
function updateYieldChart(harvests) {
    console.log('=== Updating yield chart ===');
    console.log('Harvests received:', harvests);
    console.log('Number of harvests:', harvests?.length || 0);
    
    const yieldChartEl = document.getElementById('yieldChart');
    if (!yieldChartEl) {
        console.warn('Yield chart element not found in DOM');
        return;
    }
    
    console.log('Yield chart element found');
    
    // Check if harvest tab is active
    const harvestTabPane = document.getElementById('harvest-tab');
    const isTabActive = harvestTabPane && harvestTabPane.classList.contains('active');
    
    if (!isTabActive) {
        console.log('Harvest tab is not active, storing data for later');
        // Store data and create chart when tab becomes active
        window.pendingHarvestData = harvests;
        return;
    }
    
    // Ensure the parent container and tab pane are visible
    const chartContainer = yieldChartEl.closest('.yield-chart');
    if (chartContainer) {
        chartContainer.style.display = 'block';
        chartContainer.style.visibility = 'visible';
    }
    
    // Ensure tab pane is visible
    if (harvestTabPane) {
        harvestTabPane.style.display = 'block';
        harvestTabPane.style.visibility = 'visible';
    }
    
    // Ensure canvas is visible and has dimensions
    yieldChartEl.style.display = 'block';
    yieldChartEl.style.visibility = 'visible';
    yieldChartEl.style.width = '100%';
    yieldChartEl.style.height = '300px';
    
    // Wait a bit to ensure DOM is fully rendered and canvas has dimensions
    setTimeout(() => {
        // Double check that tab is still active
        const isStillActive = harvestTabPane && harvestTabPane.classList.contains('active');
        if (!isStillActive) {
            console.log('Tab is no longer active, aborting chart creation');
            return;
        }
        
        // Double check canvas dimensions
        const rect = yieldChartEl.getBoundingClientRect();
        console.log('Canvas dimensions before chart creation:', rect.width, 'x', rect.height);
        
        if (rect.width === 0 || rect.height === 0) {
            console.warn('Canvas has zero dimensions, setting explicit size');
            yieldChartEl.style.width = '100%';
            yieldChartEl.style.height = '300px';
            yieldChartEl.style.minHeight = '300px';
            // Force a reflow
            yieldChartEl.offsetHeight;
            
            // Wait a bit more for dimensions to settle
            setTimeout(() => {
                const newRect = yieldChartEl.getBoundingClientRect();
                console.log('Canvas dimensions after setting size:', newRect.width, 'x', newRect.height);
                if (newRect.width > 0 && newRect.height > 0) {
                    createOrUpdateYieldChart(yieldChartEl, harvests);
                } else {
                    console.error('Canvas still has zero dimensions after setting size');
                }
            }, 100);
        } else {
            createOrUpdateYieldChart(yieldChartEl, harvests);
        }
    }, 300);
}

// Separate function to create or update chart
function createOrUpdateYieldChart(yieldChartEl, harvests) {
    if (!yieldChartEl) return;
    
    console.log('=== Creating/Updating Yield Chart ===');
    
    // Group harvests by month
    const monthlyData = {};
    harvests.forEach(harvest => {
        if (!harvest.harvestDate) {
            console.warn('Harvest missing date:', harvest);
            return;
        }
        
        const date = harvest.harvestDate instanceof Date ? harvest.harvestDate : new Date(harvest.harvestDate);
        
        if (isNaN(date.getTime())) {
            console.warn('Invalid date:', harvest.harvestDate);
            return;
        }
        
        const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        const monthLabel = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        
        if (!monthlyData[monthKey]) {
            monthlyData[monthKey] = {
                label: monthLabel,
                yields: [],
                count: 0
            };
        }
        const yieldValue = parseFloat(harvest.yield) || 0;
        monthlyData[monthKey].yields.push(yieldValue);
        monthlyData[monthKey].count++;
    });
    
    console.log('Monthly data grouped:', monthlyData);
    
    // Sort by date
    const sortedMonths = Object.keys(monthlyData).sort();
    let labels = sortedMonths.map(key => monthlyData[key].label);
    let data = sortedMonths.map(key => {
        const yields = monthlyData[key].yields;
        const avg = yields.length > 0 ? yields.reduce((a, b) => a + b, 0) / yields.length : 0;
        return parseFloat(avg.toFixed(2));
    });
    
    console.log('Chart labels:', labels);
    console.log('Chart data:', data);
    
    // Ensure we have data to display
    if (labels.length === 0 || data.length === 0) {
        console.warn('No data to display in chart, using placeholder');
        labels = ['Belum ada data'];
        data = [0];
    }
    
    // Ensure canvas is visible
    yieldChartEl.style.display = 'block';
    yieldChartEl.style.visibility = 'visible';
    yieldChartEl.style.width = '100%';
    yieldChartEl.style.height = 'auto';
    yieldChartEl.style.minHeight = '300px';
    
    // Always destroy existing chart and create new one to ensure it's visible
    // This is necessary because chart might have been created when tab was not active
    if (window.yieldChart) {
        console.log('Destroying existing chart to recreate (ensuring visibility)...');
        try {
            if (typeof window.yieldChart.destroy === 'function') {
                window.yieldChart.destroy();
                console.log('✓ Existing chart destroyed');
            }
        } catch (destroyError) {
            console.warn('Error destroying existing chart:', destroyError);
        }
        window.yieldChart = null;
    }
    
    // Create new chart
    if (!window.yieldChart) {
        console.log('Creating new chart');
        try {
            // Destroy any existing chart instance first
            if (window.yieldChart && typeof window.yieldChart.destroy === 'function') {
                try {
                    window.yieldChart.destroy();
                } catch (e) {
                    console.warn('Error destroying old chart:', e);
                }
            }
            
            // Ensure canvas is visible and has proper dimensions
            yieldChartEl.style.display = 'block';
            yieldChartEl.style.visibility = 'visible';
            yieldChartEl.style.width = '100%';
            yieldChartEl.style.height = 'auto';
            yieldChartEl.style.minHeight = '300px';
            
            // Get parent container dimensions
            const parentContainer = yieldChartEl.parentElement;
            const chartContainer = yieldChartEl.closest('.yield-chart');
            
            // Force a reflow to get actual dimensions
            yieldChartEl.offsetHeight;
            
            // Get actual container width
            let containerWidth = 800;
            if (chartContainer) {
                containerWidth = chartContainer.offsetWidth || chartContainer.clientWidth || 800;
            } else if (parentContainer) {
                containerWidth = parentContainer.offsetWidth || parentContainer.clientWidth || 800;
            }
            
            // Don't set explicit width/height on canvas - let Chart.js handle it with responsive: true
            console.log('Container width:', containerWidth);
            console.log('Canvas computed style:', window.getComputedStyle(yieldChartEl).width);
            
            // Check if Chart.js is loaded
            if (typeof Chart === 'undefined') {
                console.error('Chart.js is not loaded! Waiting for it to load...');
                // Wait for Chart.js to load
                let attempts = 0;
                const checkChart = setInterval(() => {
                    attempts++;
                    if (typeof Chart !== 'undefined') {
                        clearInterval(checkChart);
                        console.log('Chart.js loaded, creating chart now');
                        createOrUpdateYieldChart(yieldChartEl, harvests);
                    } else if (attempts > 10) {
                        clearInterval(checkChart);
                        console.error('Chart.js failed to load after 10 attempts');
                        showNotification('Chart.js belum dimuat. Silakan refresh halaman.', 'error');
                    }
                }, 100);
                return;
            }
            
            const yieldCtx = yieldChartEl.getContext('2d');
            if (!yieldCtx) {
                throw new Error('Could not get 2D context from canvas');
            }
            
            // Ensure we have at least one data point
            let finalLabels = labels;
            let finalData = data;
            if (labels.length === 0 || data.length === 0) {
                console.warn('No data to display in chart, using placeholder');
                finalLabels = ['Belum ada data'];
                finalData = [0];
            }
            
            console.log('Creating chart with labels:', finalLabels);
            console.log('Creating chart with data:', finalData);
            console.log('Canvas element:', yieldChartEl);
            console.log('Canvas dimensions:', yieldChartEl.offsetWidth, 'x', yieldChartEl.offsetHeight);
            console.log('Chart.js version:', Chart.version || 'unknown');
            
            window.yieldChart = new Chart(yieldCtx, {
                type: 'line',
                data: {
                    labels: finalLabels,
                    datasets: [{
                        label: 'Hasil Panen Rata-rata (ton/ha)',
                        data: finalData,
                        borderColor: '#4caf50',
                        backgroundColor: 'rgba(76, 175, 80, 0.1)',
                        borderWidth: 2,
                        tension: 0.4,
                        fill: true,
                        pointRadius: 4,
                        pointHoverRadius: 6
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: {
                        duration: 1000
                    },
                    layout: {
                        padding: {
                            top: 10,
                            bottom: 10,
                            left: 10,
                            right: 10
                        }
                    },
                    onResize: function(chart, size) {
                        console.log('Chart resized:', size);
                    },
                    devicePixelRatio: 1,
                    plugins: {
                        legend: {
                            display: true,
                            position: 'top'
                        },
                        tooltip: {
                            enabled: true,
                            callbacks: {
                                label: function(context) {
                                    return `Hasil: ${context.parsed.y.toFixed(2)} ton/ha`;
                                }
                            }
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true,
                            title: {
                                display: true,
                                text: 'Hasil Panen (ton/ha)'
                            },
                            grid: {
                                color: 'rgba(0,0,0,0.1)'
                            }
                        },
                        x: {
                            title: {
                                display: true,
                                text: 'Bulan'
                            },
                            grid: {
                                display: false
                            }
                        }
                    }
                }
            });
            console.log('✓ Chart created successfully');
            console.log('Chart instance:', window.yieldChart);
            console.log('Chart canvas:', window.yieldChart.canvas);
            console.log('Chart data:', window.yieldChart.data);
            console.log('Chart canvas element:', yieldChartEl);
            console.log('Chart canvas dimensions:', yieldChartEl.offsetWidth, 'x', yieldChartEl.offsetHeight);
            
            // Immediately update chart to ensure it renders
            try {
                window.yieldChart.update('none');
                console.log('✓ Chart updated immediately after creation');
            } catch (updateError) {
                console.warn('Error updating chart immediately:', updateError);
            }
            
            // Force chart to render after ensuring canvas is visible
            setTimeout(() => {
                if (window.yieldChart) {
                    try {
                        // Check if canvas is visible
                        const rect = yieldChartEl.getBoundingClientRect();
                        const computedStyle = window.getComputedStyle(yieldChartEl);
                        console.log('Canvas bounding rect:', rect);
                        console.log('Canvas computed style - display:', computedStyle.display);
                        console.log('Canvas computed style - visibility:', computedStyle.visibility);
                        console.log('Canvas computed style - width:', computedStyle.width);
                        console.log('Canvas computed style - height:', computedStyle.height);
                        console.log('Canvas offset dimensions:', yieldChartEl.offsetWidth, 'x', yieldChartEl.offsetHeight);
                        
                        // Ensure canvas has dimensions
                        if (rect.width === 0 || rect.height === 0) {
                            console.warn('Canvas has zero dimensions, setting explicit size');
                            const parent = yieldChartEl.parentElement;
                            const parentWidth = parent ? (parent.offsetWidth || parent.clientWidth || 800) : 800;
                            yieldChartEl.style.width = '100%';
                            yieldChartEl.style.height = '300px';
                            // Force a reflow
                            yieldChartEl.offsetHeight;
                        }
                        
                        // Force resize and update
                        console.log('Resizing and updating chart...');
                        window.yieldChart.resize();
                        window.yieldChart.update('none'); // Use 'none' to skip animation for immediate render
                        console.log('✓ Chart rendered and updated');
                        
                        // Double check after another delay
                        setTimeout(() => {
                            if (window.yieldChart) {
                                console.log('Re-rendering chart...');
                                window.yieldChart.resize();
                                window.yieldChart.update();
                                console.log('✓ Chart re-rendered');
                                
                                // Final check - verify chart is visible
                                const finalRect = yieldChartEl.getBoundingClientRect();
                                console.log('Final canvas dimensions:', finalRect.width, 'x', finalRect.height);
                                if (finalRect.width > 0 && finalRect.height > 0) {
                                    console.log('✓ Chart is visible and has dimensions');
                                } else {
                                    console.error('✗ Chart still has zero dimensions!');
                                }
                            }
                        }, 500);
                    } catch (renderError) {
                        console.error('Error rendering chart:', renderError);
                        console.error('Error stack:', renderError.stack);
                    }
                } else {
                    console.error('Chart instance is null after creation!');
                }
            }, 300);
        } catch (chartError) {
            console.error('Error creating chart:', chartError);
            console.error('Error stack:', chartError.stack);
            showNotification('Gagal membuat grafik hasil panen: ' + chartError.message, 'error');
        }
    }
}

// Update harvest table
function updateHarvestTable(harvests) {
    console.log('=== Updating harvest table ===');
    console.log('Harvests for table:', harvests);
    
    const tableBody = document.getElementById('harvest-table-body');
    if (!tableBody) {
        console.warn('Harvest table body element not found');
        return;
    }
    
    if (harvests.length === 0) {
        console.log('No harvests to display, showing empty state');
        tableBody.innerHTML = '<tr><td colspan="3" style="text-align: center; padding: 20px; color: var(--gray);">Belum ada data hasil panen</td></tr>';
        return;
    }
    
    // Sort by date (newest first)
    const sortedHarvests = [...harvests].sort((a, b) => {
        const dateA = a.harvestDate ? a.harvestDate.getTime() : 0;
        const dateB = b.harvestDate ? b.harvestDate.getTime() : 0;
        return dateB - dateA;
    });
    
    console.log('Sorted harvests for table:', sortedHarvests.length);
    
    tableBody.innerHTML = sortedHarvests.map((harvest, index) => {
        const dateStr = harvest.harvestDate
            ? harvest.harvestDate.toLocaleDateString('en-US', {
                day: 'numeric',
                month: 'long',
                year: 'numeric'
            })
            : 'Tanggal tidak tersedia';
        
        console.log(`Table row ${index + 1}:`, {
            date: dateStr,
            plantType: harvest.plantType,
            yield: harvest.yield
        });
        
        return `
            <tr>
                <td>${dateStr}</td>
                <td>${harvest.plantType || '-'}</td>
                <td><strong>${(harvest.yield || 0).toFixed(2)} ton/ha</strong></td>
            </tr>
        `;
    }).join('');
    
    console.log('✓ Harvest table updated with', sortedHarvests.length, 'rows');
}

// Show empty harvest state
function showEmptyHarvestState() {
    const currentYieldEl = document.getElementById('current-season-yield');
    const lastYieldEl = document.getElementById('last-season-yield');
    const tableBody = document.getElementById('harvest-table-body');
    
    if (currentYieldEl) currentYieldEl.textContent = '- ton/ha';
    if (lastYieldEl) lastYieldEl.textContent = '- ton/ha';
    if (tableBody) {
        tableBody.innerHTML = '<tr><td colspan="3" style="text-align: center; padding: 20px; color: var(--gray);">Belum ada data hasil panen</td></tr>';
    }
}

// Setup urgent action card on AI recommendation page
function setupUrgentActionCard() {
    const markCompleteBtn = document.getElementById('mark-complete-btn');
    const urgentCard = document.getElementById('urgent-action-card');
    
    if (markCompleteBtn && urgentCard) {
        markCompleteBtn.addEventListener('click', function() {
            // Mark as dismissed in sessionStorage
            sessionStorage.setItem('urgent-action-dismissed', 'true');
            
            // Hide the card with smooth animation
            urgentCard.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
            urgentCard.style.opacity = '0';
            urgentCard.style.transform = 'translateY(-10px)';
            
            setTimeout(() => {
                urgentCard.style.display = 'none';
            }, 300);
            
            // Show notification
            showNotification('Action marked as complete', 'success');
        });
    }
    
    // Check initial rain status if data is already available
    if (lastWeatherData && lastWeatherData.rain) {
        updateUrgentActionCard(lastWeatherData.rain);
    }
}

// Update urgent action card visibility based on rain status
function updateUrgentActionCard(rainStatus) {
    const urgentCard = document.getElementById('urgent-action-card');
    
    if (!urgentCard) {
        return; // Not on AI recommendation page
    }
    
    // Check if card was manually dismissed (stored in sessionStorage)
    const isDismissed = sessionStorage.getItem('urgent-action-dismissed') === 'true';
    
    if ((rainStatus === 'Hujan' || rainStatus === 'Rain') && !isDismissed) {
        // Show the card with animation
        urgentCard.style.display = 'block';
        urgentCard.style.opacity = '0';
        urgentCard.style.transform = 'translateY(-10px)';
        
        // Trigger animation
        setTimeout(() => {
            urgentCard.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
            urgentCard.style.opacity = '1';
            urgentCard.style.transform = 'translateY(0)';
        }, 10);
    } else if (rainStatus !== 'Hujan' && rainStatus !== 'Rain') {
        // Hide card when rain stops
        urgentCard.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
        urgentCard.style.opacity = '0';
        urgentCard.style.transform = 'translateY(-10px)';
        
        setTimeout(() => {
            urgentCard.style.display = 'none';
        }, 300);
        
        // Reset dismissed flag when rain stops
        sessionStorage.removeItem('urgent-action-dismissed');
    }
}

// Load AI Recommendations based on Firebase data
async function loadAIRecommendations() {
    try {
        console.log('Loading AI recommendations...');
        
        // Show loading state
        showRecommendationLoading();
        
        // Ensure Gemini is ready and get available models
        await ensureGeminiReady(GEMINI_API_KEY);
        console.log(`Available Gemini models: ${geminiAvailableModels.length}`, geminiAvailableModels.slice(0, 5));
        
        // Collect all user data from Firebase
        const userData = await collectUserData();
        
        if (!userData) {
            showRecommendationError('Please login first to view recommendations');
            return;
        }
        
        // Generate recommendations using Gemini AI
        await Promise.all([
            generatePlantingScheduleRecommendation(userData),
            generateWaterManagementRecommendation(userData),
            generateFertilizerRecommendation(userData)
        ]);
        
        console.log('AI recommendations loaded successfully');
    } catch (error) {
        console.error('Error loading AI recommendations:', error);
        showRecommendationError('Failed to load recommendations. Please try again later.');
    }
}

// Collect all user data from Firebase
async function collectUserData() {
    try {
        const { getCurrentUser } = await import('./firebase-auth.js');
        const user = await getCurrentUser();
        
        if (!user) {
            return null;
        }
        
        const [
            { getUserInventory },
            { getUserHarvests },
            { getUserPredictions }
        ] = await Promise.all([
            import('./firebase-auth.js'),
            import('./firebase-auth.js'),
            import('./firebase-auth.js')
        ]);
        
        const [inventory, harvests, predictions] = await Promise.all([
            getUserInventory(user.uid).catch(() => []),
            getUserHarvests(user.uid, 50).catch(() => []),
            getUserPredictions(user.uid, 50).catch(() => [])
        ]);
        
        // Get current weather data
        const currentWeather = lastWeatherData || {
            temperature: null,
            humidity: null,
            lux: null,
            wind_km_h: null,
            rain: null
        };
        
        // Load user plant type if not already loaded
        if (!userPlantType && predictions && predictions.length > 0) {
            const plantTypeCount = {};
            predictions.forEach(pred => {
                if (pred.plantType) {
                    const plantType = pred.plantType.toLowerCase();
                    plantTypeCount[plantType] = (plantTypeCount[plantType] || 0) + 1;
                }
            });
            const mostCommon = Object.entries(plantTypeCount).sort((a, b) => b[1] - a[1])[0];
            if (mostCommon) {
                userPlantType = mostCommon[0];
                userPlantTypes = Object.keys(plantTypeCount);
            }
        }
        
        return {
            inventory: inventory || [],
            harvests: harvests || [],
            predictions: predictions || [],
            weather: currentWeather,
            userPlantType: userPlantType || 'padi',
            userPlantTypes: userPlantTypes || []
        };
    } catch (error) {
        console.error('Error collecting user data:', error);
        return null;
    }
}

// Generate planting schedule recommendation using Gemini
async function generatePlantingScheduleRecommendation(userData) {
    try {
        const prompt = `You are an experienced agricultural expert. Provide optimal planting schedule recommendations based on the following data:

AVAILABLE DATA:
- Seed Inventory: ${JSON.stringify(userData.inventory.map(i => `${i.plantType} (${i.quantity} seeds)`))}
- Harvest History: ${JSON.stringify(userData.harvests.slice(0, 5).map(h => `${h.plantType} - ${h.yield} ton/ha on ${h.harvestDate?.toDate ? h.harvestDate.toDate().toLocaleDateString('en-US') : 'date not available'}`))}
- Frequently Planted Crops: ${userData.userPlantTypes.join(', ') || 'No data'}
- Current Weather: Temperature ${userData.weather.temperature || 'N/A'}°C, Humidity ${userData.weather.humidity || 'N/A'}%, Rain Status: ${userData.weather.rain || 'N/A'}

TODAY'S DATE: ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}

INSTRUCTIONS:
1. Analyze inventory data and harvest history to determine the most suitable crop to plant
2. Consider current weather and season
3. Provide optimal planting schedule in timeline format (3-4 stages: Land preparation, Seed planting, Care and maintenance, Estimated harvest)
4. Use accurate dates based on today
5. Provide practical and applicable recommendations

IMPORTANT: Respond ONLY with valid JSON, no markdown, no additional explanations. Expected JSON format:

{
  "plantType": "recommended crop name",
  "description": "brief explanation of why this crop is recommended",
  "timeline": [
    {
      "date": "start date - end date (format: DD-MM or DD-MM YYYY)",
      "description": "activity to be performed"
    }
  ]
}

If there is insufficient data, provide general recommendations based on current season and weather. Ensure the response is valid JSON that can be parsed.`;

        const recommendation = await callGeminiForRecommendation(prompt, null, 'planting-schedule-content');
        
        if (recommendation) {
            updatePlantingScheduleCard(recommendation);
        } else {
            showRecommendationError('Failed to load planting schedule recommendation', 'planting-schedule-content');
        }
    } catch (error) {
        console.error('Error generating planting schedule recommendation:', error);
        showRecommendationError('Failed to load planting schedule recommendation', 'planting-schedule-content');
    }
}

// Generate water management recommendation using Gemini
async function generateWaterManagementRecommendation(userData) {
    try {
        const currentPhase = userData.predictions && userData.predictions.length > 0 
            ? userData.predictions[0].growthPhase 
            : 'vegetatif';
        
        const prompt = `You are an experienced agricultural expert. Provide water management/irrigation recommendations based on the following data:

AVAILABLE DATA:
- Current Weather: 
  * Temperature: ${userData.weather.temperature || 'N/A'}°C
  * Humidity: ${userData.weather.humidity || 'N/A'}%
  * Light Intensity: ${userData.weather.lux || 'N/A'} Lux
  * Wind Speed: ${userData.weather.wind_km_h || 'N/A'} km/h
  * Rain Status: ${userData.weather.rain || 'N/A'}
- Plant Growth Phase: ${currentPhase}
- Crop Type: ${userData.userPlantType || 'rice'}
- Harvest History: ${userData.harvests.length > 0 ? `Average yield: ${(userData.harvests.reduce((sum, h) => sum + parseFloat(h.yield || 0), 0) / userData.harvests.length).toFixed(2)} ton/ha` : 'No data available'}

INSTRUCTIONS:
1. Analyze current weather conditions (temperature, humidity, rain)
2. Provide irrigation recommendations specific to ${currentPhase} phase
3. Consider whether it's rainy or dry season
4. Provide practical and applicable recommendations

IMPORTANT: Respond ONLY with valid JSON, no markdown, no additional explanations. Expected JSON format:

{
  "intensity": "water intensity (example: 2-3 liters per plant)",
  "frequency": "irrigation frequency (example: Every day)",
  "time": "best time for irrigation (example: Morning 06:00-08:00)",
  "notes": "additional notes or special tips"
}

Ensure the response is valid JSON that can be parsed.`;

        const recommendation = await callGeminiForRecommendation(prompt, null, 'water-management-content');
        
        if (recommendation) {
            updateWaterManagementCard(recommendation);
        } else {
            showRecommendationError('Failed to load water management recommendation', 'water-management-content');
        }
    } catch (error) {
        console.error('Error generating water management recommendation:', error);
        showRecommendationError('Failed to load water management recommendation', 'water-management-content');
    }
}

// Generate fertilizer recommendation using Gemini
async function generateFertilizerRecommendation(userData) {
    try {
        const currentPhase = userData.predictions && userData.predictions.length > 0 
            ? userData.predictions[0].growthPhase 
            : 'vegetatif';
        
        const prompt = `You are an experienced agricultural expert. Provide fertilization recommendations based on the following data:

AVAILABLE DATA:
- Crop Type: ${userData.userPlantType || 'rice'}
- Growth Phase: ${currentPhase}
- Current Weather: Temperature ${userData.weather.temperature || 'N/A'}°C, Humidity ${userData.weather.humidity || 'N/A'}%, Rain Status: ${userData.weather.rain || 'N/A'}
- Harvest History: ${userData.harvests.length > 0 ? `Average yield: ${(userData.harvests.reduce((sum, h) => sum + parseFloat(h.yield || 0), 0) / userData.harvests.length).toFixed(2)} ton/ha` : 'No data available'}
- Today's Date: ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}

INSTRUCTIONS:
1. Provide fertilization recommendations suitable for ${currentPhase} phase
2. Consider crop type ${userData.userPlantType || 'rice'}
3. Provide 2-3 recommended fertilizer types (Urea, NPK, SP-36, KCL, etc.)
4. Provide appropriate dosage in kg/ha
5. Provide appropriate fertilization timing (relative to today, example: "Next week", "2 weeks from now", "Next month")

IMPORTANT: Respond ONLY with valid JSON, no markdown, no additional explanations. Expected JSON format:

{
  "fertilizers": [
    {
      "name": "fertilizer name (example: Urea)",
      "dose": "dosage in kg/ha (example: 150 kg/ha)",
      "time": "fertilization timing (example: Next week)"
    }
  ],
  "notes": "additional notes or special tips"
}

Ensure the response is valid JSON that can be parsed.`;

        const recommendation = await callGeminiForRecommendation(prompt, null, 'fertilizer-content');
        
        if (recommendation) {
            updateFertilizerCard(recommendation);
        } else {
            showRecommendationError('Failed to load fertilizer recommendation', 'fertilizer-content');
        }
    } catch (error) {
        console.error('Error generating fertilizer recommendation:', error);
        showRecommendationError('Failed to load fertilizer recommendation', 'fertilizer-content');
    }
}

// Call Gemini API for recommendation - using only gemini-2.0-flash (proven to work)
async function callGeminiForRecommendation(prompt, cardId = null, contentId = null) {
    try {
        // Use only the proven working model: gemini-2.0-flash with v1beta endpoint
        const modelName = 'models/gemini-2.0-flash';
        const apiVersion = 'v1beta';
        const url = `https://generativelanguage.googleapis.com/${apiVersion}/${modelName}:generateContent?key=${GEMINI_API_KEY}`;
        
        console.log(`Calling Gemini API: ${modelName} with ${apiVersion} endpoint`);
        
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                contents: [{
                    parts: [{
                        text: prompt
                    }]
                }],
                generationConfig: {
                    temperature: 0.7,
                    topK: 40,
                    topP: 0.95,
                    maxOutputTokens: 1024,
                }
            })
        });
        
        if (!response.ok) {
            const errorText = await response.text();
            let errorData;
            try {
                errorData = JSON.parse(errorText);
            } catch {
                errorData = { error: { message: errorText } };
            }
            
            const status = response.status;
            const errorMessage = errorData?.error?.message || errorText;
            
            console.error(`Gemini API error (${modelName}, ${apiVersion}):`, status, errorMessage);
            
            // Handle specific errors
            if (status === 403) {
                if (errorMessage.includes('leaked') || errorMessage.includes('API key')) {
                    if (contentId) {
                        showRecommendationError('Invalid Gemini API key. Please contact administrator to update the API key.', contentId);
                    }
                    return null;
                }
            }
            
            if (status === 429) {
                if (contentId) {
                    showRecommendationError('Gemini API quota has been exhausted. Please try again later or check Google Cloud billing.', contentId);
                }
                return null;
            }
            
            if (contentId) {
                showRecommendationError('Failed to load recommendation. Please try again later.', contentId);
            }
            return null;
        }
        
        const data = await response.json();
        const candidate = data.candidates?.[0];
        
        if (!candidate) {
            console.error('No candidate in response');
            if (contentId) {
                showRecommendationError('Failed to load recommendation. Please try again later.', contentId);
            }
            return null;
        }
        
        const text = extractGeminiText(candidate);
        
        if (!text) {
            console.error('No text in response');
            if (contentId) {
                showRecommendationError('Failed to load recommendation. Please try again later.', contentId);
            }
            return null;
        }
        
        // Try to extract and parse JSON
        let jsonText = text.trim();
        
        // Remove markdown code blocks if present
        jsonText = jsonText.replace(/```json\s*/g, '').replace(/```\s*/g, '');
        
        // Extract JSON object from response
        const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            jsonText = jsonMatch[0];
        }
        
        try {
            const result = JSON.parse(jsonText);
            console.log(`✓ Gemini recommendation generated successfully with model ${modelName} (${apiVersion})`);
            return result;
        } catch (parseError) {
            // If JSON parsing fails, try to create a structured response from plain text
            console.warn('JSON Parse Error, attempting to format as structured response:', parseError);
            console.log('Response Text:', text);
            
            // Return a fallback structured response based on text content
            const fallbackResult = createFallbackRecommendation(text, prompt);
            if (fallbackResult) {
                console.log(`✓ Using fallback formatted response from ${modelName}`);
                return fallbackResult;
            }
            
            console.error('Invalid JSON response and fallback failed');
            if (contentId) {
                showRecommendationError('Failed to load recommendation. Please try again later.', contentId);
            }
            return null;
        }
    } catch (error) {
        console.error('Error in callGeminiForRecommendation:', error);
        if (contentId) {
            showRecommendationError('Gagal memuat rekomendasi. Silakan coba lagi nanti.', contentId);
        }
        return null;
    }
}

// Create fallback recommendation structure from plain text response
function createFallbackRecommendation(text, prompt) {
    try {
        // Try to extract key information from text based on prompt type
        if (prompt.includes('jadwal tanam') || prompt.includes('Jadwal Tanam')) {
            // Planting schedule fallback
            const plantMatch = text.match(/(padi|jagung|kedelai|cabai|tomat|terong|kacang|bawang|wortel|kubis|sawi|bayam|kangkung)/i);
            const plantType = plantMatch ? plantMatch[1] : 'plant';
            
            return {
                plantType: plantType,
                description: text.substring(0, 200) + (text.length > 200 ? '...' : ''),
                timeline: [
                    { date: 'Immediately', description: 'Land and seed preparation' },
                    { date: '1-2 weeks', description: 'Seed planting' },
                    { date: '3-4 months', description: 'Care and maintenance' },
                    { date: '4-5 months', description: 'Estimated harvest' }
                ]
            };
        } else if (prompt.includes('water management') || prompt.includes('irrigation')) {
            // Water management fallback
            return {
                intensity: '2-3 cm on surface',
                frequency: 'Every 3 days',
                time: 'Morning 06:00-08:00',
                notes: text.substring(0, 150) + (text.length > 150 ? '...' : '')
            };
        } else if (prompt.includes('fertilization') || prompt.includes('fertilizer')) {
            // Fertilizer fallback
            return {
                fertilizers: [
                    { name: 'Urea', dose: '150 kg/ha', time: 'Next week' },
                    { name: 'NPK', dose: '200 kg/ha', time: 'In 2 weeks' }
                ],
                notes: text.substring(0, 150) + (text.length > 150 ? '...' : '')
            };
        }
        
        return null;
    } catch (error) {
        console.error('Error creating fallback recommendation:', error);
        return null;
    }
}

// Update planting schedule card
function updatePlantingScheduleCard(recommendation) {
    const contentEl = document.getElementById('planting-schedule-content');
    if (!contentEl) return;
    
    if (!recommendation || typeof recommendation !== 'object') {
        contentEl.innerHTML = '<p style="color: var(--gray);">Insufficient data to provide planting schedule recommendation. Please input inventory data or harvest results first.</p>';
        return;
    }
    
    const plantType = recommendation.plantType || 'plant';
    const description = recommendation.description || '';
    const timeline = Array.isArray(recommendation.timeline) ? recommendation.timeline : [];
    
    if (timeline.length === 0) {
        // If no timeline, create a default one
        const defaultTimeline = [
            { date: 'Immediately', description: 'Land and seed preparation' },
            { date: '1-2 weeks', description: 'Seed planting' },
            { date: '3-4 months', description: 'Care and maintenance' },
            { date: '4-5 months', description: 'Estimated harvest' }
        ];
        
        const timelineHTML = defaultTimeline.map(item => `
            <div class="timeline-item">
                <div class="timeline-date">${item.date || 'TBD'}</div>
                <div class="timeline-desc">${item.description || ''}</div>
            </div>
        `).join('');
        
        contentEl.innerHTML = `
            <p>Best time to plant <strong>${plantType}</strong>:</p>
            ${description ? `<p style="font-size: 0.9em; color: var(--gray); margin-bottom: 15px;">${description}</p>` : ''}
            <div class="timeline">
                ${timelineHTML}
            </div>
        `;
        return;
    }
    
    const timelineHTML = timeline.map(item => `
        <div class="timeline-item">
            <div class="timeline-date">${item.date || 'TBD'}</div>
            <div class="timeline-desc">${item.description || ''}</div>
        </div>
    `).join('');
    
    contentEl.innerHTML = `
        <p>Best time to plant <strong>${plantType}</strong>:</p>
        ${description ? `<p style="font-size: 0.9em; color: var(--gray); margin-bottom: 15px;">${description}</p>` : ''}
        <div class="timeline">
            ${timelineHTML}
        </div>
    `;
}

// Update water management card
function updateWaterManagementCard(recommendation) {
    const contentEl = document.getElementById('water-management-content');
    if (!contentEl) return;
    
    if (!recommendation || typeof recommendation !== 'object') {
        contentEl.innerHTML = '<p style="color: var(--gray);">Weather data not available. Recommendations will appear after weather data is connected.</p>';
        return;
    }
    
    const intensity = recommendation.intensity || '2-3 liters per plant';
    const frequency = recommendation.frequency || 'Every day';
    const time = recommendation.time || 'Morning 06:00-08:00';
    const notes = recommendation.notes || '';
    
    const notesHTML = notes ? `<li style="font-style: italic; color: var(--gray);">${notes}</li>` : '';
    
    contentEl.innerHTML = `
        <p>Irrigation recommendations based on current weather conditions:</p>
        <ul>
            <li><strong>Intensity:</strong> ${intensity}</li>
            <li><strong>Frequency:</strong> ${frequency}</li>
            <li><strong>Time:</strong> ${time}</li>
            ${notesHTML}
        </ul>
    `;
}

// Update fertilizer card
function updateFertilizerCard(recommendation) {
    const contentEl = document.getElementById('fertilizer-content');
    if (!contentEl) return;
    
    if (!recommendation || typeof recommendation !== 'object') {
        contentEl.innerHTML = '<p style="color: var(--gray);">Insufficient data to provide fertilizer recommendation.</p>';
        return;
    }
    
    const fertilizers = Array.isArray(recommendation.fertilizers) ? recommendation.fertilizers : [];
    
    if (fertilizers.length === 0) {
        // If no fertilizers provided, create default recommendations
        const defaultFertilizers = [
            { name: 'Urea', dose: '150 kg/ha', time: 'Next week' },
            { name: 'NPK', dose: '200 kg/ha', time: '2 weeks from now' }
        ];
        
        const fertilizerHTML = defaultFertilizers.map(fert => `
            <div class="fertilizer-item">
                <span class="fert-name">${fert.name || 'Fertilizer'}</span>
                <span class="fert-dose">${fert.dose || 'N/A'}</span>
                <span class="fert-time">${fert.time || 'TBD'}</span>
            </div>
        `).join('');
        
        const notesHTML = recommendation.notes ? `<p style="font-size: 0.9em; color: var(--gray); margin-top: 15px; font-style: italic;">${recommendation.notes}</p>` : '';
        
        contentEl.innerHTML = `
            <p>Fertilization schedule and dosage:</p>
            <div class="fertilizer-plan">
                ${fertilizerHTML}
            </div>
            ${notesHTML}
        `;
        return;
    }
    
    const fertilizerHTML = fertilizers.map(fert => `
        <div class="fertilizer-item">
            <span class="fert-name">${fert.name || 'Fertilizer'}</span>
            <span class="fert-dose">${fert.dose || 'N/A'}</span>
            <span class="fert-time">${fert.time || 'TBD'}</span>
        </div>
    `).join('');
    
    const notesHTML = recommendation.notes ? `<p style="font-size: 0.9em; color: var(--gray); margin-top: 15px; font-style: italic;">${recommendation.notes}</p>` : '';
    
    contentEl.innerHTML = `
        <p>Fertilization schedule and dosage:</p>
        <div class="fertilizer-plan">
            ${fertilizerHTML}
        </div>
        ${notesHTML}
    `;
}

// Show loading state for recommendations
function showRecommendationLoading() {
    const contents = ['planting-schedule-content', 'water-management-content', 'fertilizer-content'];
    contents.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.innerHTML = '<div class="loading-recommendation"><i class="fas fa-spinner fa-spin"></i> <span>Analyzing data for recommendations...</span></div>';
        }
    });
}

// Show error state for recommendations
function showRecommendationError(message, contentId = null) {
    if (contentId) {
        const el = document.getElementById(contentId);
        if (el) {
            el.innerHTML = `<p style="color: var(--error);">${message}</p>`;
        }
    } else {
        const contents = ['planting-schedule-content', 'water-management-content', 'fertilizer-content'];
        contents.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.innerHTML = `<p style="color: var(--error);">${message}</p>`;
            }
        });
    }
}

// Load and display predictions list
async function loadPredictionsList() {
    try {
        const { getCurrentUser } = await import('./firebase-auth.js');
        const user = await getCurrentUser();
        
        if (!user) {
            return;
        }
        
        const { getUserPredictions } = await import('./firebase-auth.js');
        const predictions = await getUserPredictions(user.uid);
        
        const farmsContainer = document.getElementById('farms-container');
        const emptyState = document.getElementById('empty-state');
        
        if (!farmsContainer) return;
        
        if (predictions.length === 0) {
            if (emptyState) emptyState.style.display = 'block';
            farmsContainer.innerHTML = '';
            return;
        }
        
        if (emptyState) emptyState.style.display = 'none';
        
        // Sort predictions by creation date (newest first)
        predictions.sort((a, b) => {
            const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt);
            const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
            return dateB - dateA;
        });
        
        // Calculate days remaining and update status
        const now = new Date();
        farmsContainer.innerHTML = predictions.map((pred, index) => {
            // Safely parse createdAt
            let createdAt;
            try {
                createdAt = pred.createdAt?.toDate ? pred.createdAt.toDate() : new Date(pred.createdAt);
                if (isNaN(createdAt.getTime())) createdAt = new Date();
            } catch {
                createdAt = new Date();
            }
            
            // Safely parse lastUpdated
            let lastUpdated;
            try {
                if (pred.lastUpdated?.toDate) {
                    lastUpdated = pred.lastUpdated.toDate();
                } else if (pred.updatedAt?.toDate) {
                    lastUpdated = pred.updatedAt.toDate();
                } else if (pred.lastUpdated) {
                    lastUpdated = new Date(pred.lastUpdated);
                } else if (pred.updatedAt) {
                    lastUpdated = new Date(pred.updatedAt);
                } else {
                    lastUpdated = createdAt;
                }
                if (isNaN(lastUpdated.getTime())) lastUpdated = createdAt;
            } catch {
                lastUpdated = createdAt;
            }
            
            // Safely get daysRemaining
            // If harvestDays is 0 or missing, calculate from harvestDate
            let harvestDays = Number(pred.harvestDays) || 0;
            if (harvestDays === 0 && pred.harvestDate) {
                try {
                    const harvestDate = pred.harvestDate?.toDate ? pred.harvestDate.toDate() : new Date(pred.harvestDate);
                    if (!isNaN(harvestDate.getTime())) {
                        const daysUntilHarvest = Math.ceil((harvestDate - lastUpdated) / (1000 * 60 * 60 * 24));
                        if (daysUntilHarvest > 0) {
                            harvestDays = daysUntilHarvest;
                            console.log('Calculated harvestDays from harvestDate:', harvestDays, 'days');
                        }
                    }
                } catch (e) {
                    console.warn('Error calculating harvestDays from harvestDate:', e);
                }
            }
            
            const daysRemaining = Number(pred.daysRemaining) || harvestDays || 0;
            
            // Debug logging - use JSON.stringify to see full object
            console.log('=== PREDICTION DATA ===');
            console.log('ID:', pred.id);
            console.log('Raw daysRemaining:', pred.daysRemaining, typeof pred.daysRemaining);
            console.log('Raw harvestDays:', pred.harvestDays, typeof pred.harvestDays);
            console.log('Parsed daysRemaining:', daysRemaining);
            console.log('Raw lastUpdated:', pred.lastUpdated);
            console.log('Parsed lastUpdated:', lastUpdated, lastUpdated instanceof Date ? lastUpdated.toISOString() : 'INVALID');
            console.log('Raw createdAt:', pred.createdAt);
            console.log('Parsed createdAt:', createdAt, createdAt instanceof Date ? createdAt.toISOString() : 'INVALID');
            console.log('Full pred object:', JSON.stringify(pred, null, 2));
            
            // Safely calculate daysSinceUpdate
            // If lastUpdated is in the future or same as now, use 0
            const timeDiff = now - lastUpdated;
            const daysSinceUpdate = timeDiff > 0 ? Math.floor(timeDiff / (1000 * 60 * 60 * 24)) : 0;
            const validDaysSinceUpdate = isNaN(daysSinceUpdate) || daysSinceUpdate < 0 ? 0 : daysSinceUpdate;
            
            console.log('=== DAYS CALCULATION ===');
            console.log('Now:', now.toISOString());
            console.log('LastUpdated:', lastUpdated instanceof Date ? lastUpdated.toISOString() : 'INVALID DATE');
            console.log('Time diff (ms):', timeDiff);
            console.log('Days since update:', daysSinceUpdate);
            console.log('Valid days since update:', validDaysSinceUpdate);
            console.log('Days remaining (from data):', daysRemaining);
            console.log('Calculation:', `${daysRemaining} - ${validDaysSinceUpdate} = ${daysRemaining - validDaysSinceUpdate}`);
            console.log('Final updatedDaysRemaining:', Math.max(0, daysRemaining - validDaysSinceUpdate));
            console.log('========================');
            
            // Update days remaining based on days since last update
            const updatedDaysRemaining = Math.max(0, daysRemaining - validDaysSinceUpdate);
            const status = updatedDaysRemaining <= 0 ? 'completed' : 'active';
            const progress = pred.harvestDays ? Math.max(0, Math.min(100, ((pred.harvestDays - updatedDaysRemaining) / pred.harvestDays) * 100)) : 0;
            
            return `
                <div class="farm-card" data-prediction-id="${pred.id || index}">
                    <div class="farm-card-header">
                        <div class="farm-info">
                            <h3>${pred.farmName || `Farm ${pred.plantType || 'Plant'}`}</h3>
                            <p>${pred.plantType || 'Plant'} • ${pred.landArea || 0} ha • ${pred.growthPhase || 'N/A'}</p>
                        </div>
                        <div class="farm-status ${status}">
                            ${status === 'active' ? 'Active' : 'Completed'}
                        </div>
                    </div>
                    <div class="farm-details">
                        <div class="farm-detail-item">
                            <div class="farm-detail-label">Productivity</div>
                            <div class="farm-detail-value">${(pred.productivity || 0).toFixed(2)} ton</div>
                        </div>
                        <div class="farm-detail-item">
                            <div class="farm-detail-label">Revenue</div>
                            <div class="farm-detail-value">Rp ${(pred.revenue || 0).toLocaleString('en-US')}</div>
                        </div>
                        <div class="farm-detail-item">
                            <div class="farm-detail-label">Days Remaining</div>
                            <div class="farm-detail-value">${updatedDaysRemaining} days</div>
                        </div>
                        <div class="farm-detail-item">
                            <div class="farm-detail-label">Accuracy</div>
                            <div class="farm-detail-value">${pred.accuracy || 85}%</div>
                        </div>
                    </div>
                    ${status === 'active' ? `
                    <div class="prediction-progress">
                        <div class="progress-bar-container">
                            <div class="progress-bar" style="width: ${progress}%"></div>
                        </div>
                        <div class="progress-text">Progress: ${progress.toFixed(0)}% to harvest</div>
                    </div>
                    ` : ''}
                    <div class="farm-actions">
                        ${status === 'active' ? `
                        <button class="farm-action-btn refresh" onclick="refreshPrediction('${pred.id || index}')">
                            <i class="fas fa-sync-alt"></i>
                            Refresh
                        </button>
                        ` : ''}
                        <button class="farm-action-btn delete" onclick="deletePrediction('${pred.id || index}')">
                            <i class="fas fa-trash"></i>
                            Delete
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading predictions:', error);
        const farmsContainer = document.getElementById('farms-container');
        if (farmsContainer) {
            farmsContainer.innerHTML = '<p style="text-align: center; color: var(--gray); padding: 20px;">Failed to load prediction data</p>';
        }
    }
}

// Refresh prediction (recalculate)
async function refreshPrediction(predictionId) {
    try {
        const { getCurrentUser } = await import('./firebase-auth.js');
        const user = await getCurrentUser();
        
        if (!user) {
            showNotification('Please login first', 'error');
            return;
        }
        
        const { getUserPredictions } = await import('./firebase-auth.js');
        const predictions = await getUserPredictions(user.uid);
        const prediction = predictions.find(p => (p.id || '') === predictionId);
        
        if (!prediction) {
            showNotification('Prediction not found', 'error');
            return;
        }
        
        showNotification('Updating prediction...', 'info');
        
        // Recalculate prediction
        const formData = {
            farmName: prediction.farmName,
            plantType: prediction.plantType,
            landArea: prediction.landArea,
            growthPhase: prediction.growthPhase,
            soilType: prediction.soilType,
            latitude: prediction.latitude,
            longitude: prediction.longitude,
            address: prediction.address
        };
        
        const newPredictions = await calculatePredictionsWithGemini(formData);
        
        // Update prediction in Firestore
        const { updatePredictionInFirestore } = await import('./firebase-auth.js');
        const updatedData = {
            ...newPredictions,
            lastUpdated: new Date(),
            daysRemaining: newPredictions.harvestDays || 0
        };
        
        await updatePredictionInFirestore(user.uid, predictionId, updatedData);
        
        showNotification('Prediction updated successfully', 'success');
        
        // Reload predictions list
        loadPredictionsList();
    } catch (error) {
        console.error('Error refreshing prediction:', error);
        showNotification('Failed to update prediction: ' + error.message, 'error');
    }
}

// Delete prediction
async function deletePrediction(predictionId) {
    if (!confirm('Are you sure you want to delete this prediction?')) {
        return;
    }
    
    try {
        const { getCurrentUser } = await import('./firebase-auth.js');
        const user = await getCurrentUser();
        
        if (!user) {
            showNotification('Please login first', 'error');
            return;
        }
        
        const { deletePredictionFromFirestore } = await import('./firebase-auth.js');
        await deletePredictionFromFirestore(user.uid, predictionId);
        
        showNotification('Prediction deleted successfully', 'success');
        
        // Reload predictions list
        loadPredictionsList();
    } catch (error) {
        console.error('Error deleting prediction:', error);
        showNotification('Failed to delete prediction: ' + error.message, 'error');
    }
}

// Setup refresh button handlers
function setupPredictionRefreshHandlers() {
    // Handlers are set up via onclick in the HTML, but we can add event delegation here if needed
    window.refreshPrediction = refreshPrediction;
    window.deletePrediction = deletePrediction;
}

// Setup location handler
function setupLocationHandler() {
    const getLocationBtn = document.getElementById('get-location-btn');
    const changeLocationBtn = document.getElementById('change-location-btn');
    const locationStatus = document.getElementById('location-status');
    const locationInfo = document.getElementById('location-info');
    
    // Check if location is already stored
    const storedLat = localStorage.getItem('userLatitude');
    const storedLng = localStorage.getItem('userLongitude');
    const storedAddress = localStorage.getItem('userAddress');
    
    if (storedLat && storedLng && storedAddress) {
        // Use stored location
        document.getElementById('user-latitude').value = storedLat;
        document.getElementById('user-longitude').value = storedLng;
        document.getElementById('user-address').value = storedAddress;
        document.getElementById('location-address').textContent = storedAddress;
        locationInfo.style.display = 'flex';
        if (getLocationBtn) getLocationBtn.style.display = 'none';
    } else {
        // Automatically get location on page load
        setTimeout(async () => {
            await getUserLocation();
        }, 500); // Small delay to ensure page is fully loaded
    }
    
    if (getLocationBtn) {
        getLocationBtn.addEventListener('click', async () => {
            await getUserLocation();
        });
    }
    
    if (changeLocationBtn) {
        changeLocationBtn.addEventListener('click', async () => {
            locationInfo.style.display = 'none';
            if (getLocationBtn) getLocationBtn.style.display = 'flex';
            await getUserLocation();
        });
    }
}

// Get user location
async function getUserLocation() {
    const getLocationBtn = document.getElementById('get-location-btn');
    const locationStatus = document.getElementById('location-status');
    const locationInfo = document.getElementById('location-info');
    const locationAddress = document.getElementById('location-address');
    
    if (!navigator.geolocation) {
        showNotification('Browser Anda tidak mendukung geolocation', 'error');
        if (getLocationBtn) {
            getLocationBtn.style.display = 'flex';
        }
        return;
    }
    
    // Show loading state
    if (getLocationBtn) {
        getLocationBtn.disabled = true;
        getLocationBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Mendapatkan lokasi...';
    }
    
    // Show loading in location info if button is hidden
    if (locationInfo && locationInfo.style.display === 'flex' && locationAddress) {
        locationAddress.textContent = 'Mendapatkan lokasi...';
    }
    
    try {
        const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 0
            });
        });
        
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        
        // Get address from coordinates (reverse geocoding)
        const address = await reverseGeocode(latitude, longitude);
        
        // Store location data
        document.getElementById('user-latitude').value = latitude;
        document.getElementById('user-longitude').value = longitude;
        document.getElementById('user-address').value = address;
        if (locationAddress) locationAddress.textContent = address;
        
        // Store in localStorage
        localStorage.setItem('userLatitude', latitude);
        localStorage.setItem('userLongitude', longitude);
        localStorage.setItem('userAddress', address);
        
        // Show location info
        if (locationInfo) {
            locationInfo.style.display = 'flex';
        }
        if (getLocationBtn) {
            getLocationBtn.style.display = 'none';
        }
        
        showNotification('Lokasi berhasil didapatkan', 'success');
    } catch (error) {
        console.error('Error getting location:', error);
        let errorMessage = 'Gagal mendapatkan lokasi';
        if (error.code === 1) {
            errorMessage = 'Akses lokasi ditolak. Harap izinkan akses lokasi di pengaturan browser';
            // Show button if location was denied
            if (getLocationBtn) {
                getLocationBtn.style.display = 'flex';
            }
            if (locationInfo) {
                locationInfo.style.display = 'none';
            }
        } else if (error.code === 2) {
            errorMessage = 'Lokasi tidak dapat ditentukan';
        } else if (error.code === 3) {
            errorMessage = 'Waktu permintaan lokasi habis';
        }
        showNotification(errorMessage, 'error');
        
        // Show button on error
        if (getLocationBtn) {
            getLocationBtn.style.display = 'flex';
        }
        if (locationInfo) {
            locationInfo.style.display = 'none';
        }
    } finally {
        if (getLocationBtn) {
            getLocationBtn.disabled = false;
            getLocationBtn.innerHTML = '<i class="fas fa-location-arrow"></i> Dapatkan Lokasi Saya';
        }
    }
}

// Reverse geocoding - get address from coordinates
async function reverseGeocode(latitude, longitude) {
    try {
        // Using OpenStreetMap Nominatim API (free, no API key needed)
        const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`,
            {
                headers: {
                    'User-Agent': 'Agromett App'
                }
            }
        );
        
        if (!response.ok) {
            throw new Error('Reverse geocoding failed');
        }
        
        const data = await response.json();
        
        if (data.address) {
            const addr = data.address;
            // Build address string
            const addressParts = [];
            if (addr.village || addr.town || addr.city) {
                addressParts.push(addr.village || addr.town || addr.city);
            }
            if (addr.state_district || addr.region) {
                addressParts.push(addr.state_district || addr.region);
            }
            if (addr.state) {
                addressParts.push(addr.state);
            }
            if (addr.country) {
                addressParts.push(addr.country);
            }
            
            return addressParts.length > 0 ? addressParts.join(', ') : `${latitude}, ${longitude}`;
        }
        
        return `${latitude}, ${longitude}`;
    } catch (error) {
        console.error('Error in reverse geocoding:', error);
        return `${latitude}, ${longitude}`;
    }
}

// Get weather data for location using Gemini AI (primary) or OpenWeatherMap (fallback)
async function getWeatherData(latitude, longitude) {
    // Try using Gemini AI first (no external API key needed)
    try {
        console.log('Fetching weather data using Gemini AI...');
        const geminiWeatherData = await getWeatherDataFromGemini(latitude, longitude);
        if (geminiWeatherData) {
            console.log('✓ Weather data successfully fetched from Gemini AI');
            return geminiWeatherData;
        }
    } catch (error) {
        console.warn('Gemini AI weather fetch failed, trying OpenWeatherMap...', error);
    }
    
    // Fallback to OpenWeatherMap if Gemini fails
    try {
        // Get API key from config.js
        const API_KEY = (typeof CONFIG !== 'undefined' && CONFIG.OPENWEATHER_API_KEY) 
            ? CONFIG.OPENWEATHER_API_KEY 
            : (typeof window !== 'undefined' && window.CONFIG && window.CONFIG.OPENWEATHER_API_KEY)
                ? window.CONFIG.OPENWEATHER_API_KEY
                : '';
        const currentWeatherUrl = `https://api.openweathermap.org/data/2.5/weather?lat=${latitude}&lon=${longitude}&appid=${API_KEY}&units=metric&lang=id`;
        const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?lat=${latitude}&lon=${longitude}&appid=${API_KEY}&units=metric&lang=id`;
        
        console.log('Fetching weather data from OpenWeatherMap...');
        
        const [currentResponse, forecastResponse] = await Promise.all([
            fetch(currentWeatherUrl).catch(err => {
                console.error('Error fetching current weather:', err);
                return { ok: false, status: 0 };
            }),
            fetch(forecastUrl).catch(err => {
                console.error('Error fetching forecast:', err);
                return { ok: false, status: 0 };
            })
        ]);
        
        if (!currentResponse.ok || !forecastResponse.ok) {
            // If API fails, use fallback weather estimation
            let errorMessage = '';
            try {
                const errorData = await currentResponse.json().catch(() => null);
                if (errorData) {
                    errorMessage = errorData.message || '';
                    console.error('OpenWeatherMap API Error:', errorData);
                }
            } catch (e) {
                // Response might not be JSON
            }
            
            if (currentResponse.status === 401) {
                console.warn('OpenWeatherMap API 401 Unauthorized. Error:', errorMessage || 'API key may need activation (can take up to 2 hours). Using estimated weather data.');
            } else if (currentResponse.status === 0) {
                console.warn('OpenWeatherMap API request failed (network error). Using estimated weather data.');
            } else {
                console.warn('Weather API failed with status:', currentResponse.status, errorMessage || 'Using estimated weather data.');
            }
            return getEstimatedWeatherData(latitude, longitude);
        }
        
        const currentData = await currentResponse.json();
        const forecastData = await forecastResponse.json();
        
        // Validate response data
        if (!currentData || !forecastData || !forecastData.list) {
            console.warn('Invalid weather data response. Using estimated weather data.');
            return getEstimatedWeatherData(latitude, longitude);
        }
        
        // Calculate averages from forecast (last 5 days)
        const forecasts = forecastData.list.slice(0, 40); // ~5 days of 3-hourly forecasts
        const temps = forecasts.map(f => f.main.temp);
        const humidities = forecasts.map(f => f.main.humidity);
        const rains = forecasts.map(f => (f.rain && f.rain['3h']) || 0);
        const winds = forecasts.map(f => f.wind.speed * 3.6); // Convert m/s to km/h
        
        const tempAvg = (temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1);
        const tempMin = Math.min(...temps).toFixed(1);
        const tempMax = Math.max(...temps).toFixed(1);
        const humidityAvg = Math.round(humidities.reduce((a, b) => a + b, 0) / humidities.length);
        const rainfall = rains.reduce((a, b) => a + b, 0).toFixed(1);
        const windSpeed = (winds.reduce((a, b) => a + b, 0) / winds.length).toFixed(1);
        const condition = currentData.weather[0].description;
        
        // Determine impact
        let impact = '';
        if (parseFloat(tempAvg) > 35) {
            impact = 'High temperature can reduce productivity. More intensive irrigation needed.';
        } else if (parseFloat(tempAvg) < 20) {
            impact = 'Low temperature can slow growth. Plant protection needed.';
        } else if (parseFloat(rainfall) > 100) {
            impact = 'High rainfall. Attention needed for drainage and disease prevention.';
        } else if (parseFloat(rainfall) < 10) {
            impact = 'Low rainfall. Additional irrigation needed to maintain soil moisture.';
        } else {
            impact = 'Weather conditions are relatively optimal for plant growth.';
        }
        
        return {
            tempAvg,
            tempMin,
            tempMax,
            humidityAvg,
            rainfall,
            windSpeed,
            condition,
            impact,
            days: 5
        };
    } catch (error) {
        console.warn('OpenWeatherMap failed, using estimated weather data:', error);
        // Final fallback to estimated weather
        return getEstimatedWeatherData(latitude, longitude);
    }
}

// Get weather data from Gemini AI
async function getWeatherDataFromGemini(latitude, longitude) {
    try {
        // Get address for better context
        const address = await reverseGeocode(latitude, longitude).catch(() => `${latitude}, ${longitude}`);
        
        // Determine region in Indonesia
        const isJava = latitude > -8 && latitude < -6;
        const isSumatra = latitude > -6 && latitude < 6;
        const isKalimantan = latitude > -4 && latitude < 7 && longitude > 108 && longitude < 119;
        const isSulawesi = latitude > -6 && latitude < 2 && longitude > 118 && longitude < 125;
        const isPapua = latitude > -10 && latitude < 0 && longitude > 130 && longitude < 141;
        const isBali = latitude > -8.5 && latitude < -8 && longitude > 115 && longitude < 115.5;
        
        let region = 'Indonesia';
        if (isJava) region = 'Jawa';
        else if (isSumatra) region = 'Sumatera';
        else if (isKalimantan) region = 'Kalimantan';
        else if (isSulawesi) region = 'Sulawesi';
        else if (isPapua) region = 'Papua';
        else if (isBali) region = 'Bali';
        
        const currentDate = new Date().toLocaleDateString('id-ID', { 
            weekday: 'long', 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric' 
        });
        
        const prompt = `Kamu adalah ahli meteorologi Indonesia. Berikan informasi cuaca terkini untuk lokasi berikut:

LOKASI:
- Koordinat: ${latitude}, ${longitude}
- Alamat: ${address}
- Wilayah: ${region}, Indonesia
- Tanggal: ${currentDate}

TUGAS:
Berdasarkan pengetahuanmu tentang iklim Indonesia dan kondisi cuaca terkini, berikan estimasi data cuaca untuk 5-7 hari terakhir di lokasi tersebut.

PENTING:
- Gunakan pengetahuan tentang iklim tropis Indonesia
- Pertimbangkan musim saat ini (kemarau atau hujan) di ${region}
- Berikan data yang realistis untuk wilayah ${region}
- Fokus pada data yang relevan untuk pertanian

WAJIB kembalikan HANYA JSON berikut (tanpa teks apapun sebelum atau sesudahnya):
{
    "tempAvg": <suhu rata-rata dalam derajat celcius, contoh: 28.5>,
    "tempMin": <suhu minimum, contoh: 24.0>,
    "tempMax": <suhu maksimum, contoh: 32.0>,
    "humidityAvg": <kelembaban rata-rata dalam persen, contoh: 75>,
    "rainfall": <total curah hujan dalam mm untuk 5-7 hari terakhir, contoh: 45.5>,
    "windSpeed": <kecepatan angin rata-rata dalam km/jam, contoh: 10.5>,
    "condition": <kondisi cuaca dalam bahasa Indonesia, contoh: "Cerah berawan dengan kemungkinan hujan sore">,
    "impact": <dampak cuaca terhadap pertanian dalam 1 kalimat, contoh: "Kondisi cuaca relatif optimal untuk pertumbuhan tanaman">
}

PENTING: 
- Hanya kembalikan JSON murni, tidak ada markdown code blocks
- Tidak ada teks sebelum atau sesudah JSON
- Semua nilai harus berupa angka (kecuali condition dan impact yang berupa string)
- Gunakan data yang realistis untuk iklim tropis Indonesia di ${region}`;

        const modelName = 'models/gemini-2.0-flash';
        const apiVersion = 'v1beta';
        const endpoint = `https://generativelanguage.googleapis.com/${apiVersion}/${modelName}:generateContent?key=${GEMINI_API_KEY}`;
        
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                contents: [{
                    role: 'user',
                    parts: [{
                        text: prompt
                    }]
                }],
                generationConfig: {
                    temperature: 0.3,
                    topK: 1,
                    topP: 0.8,
                    maxOutputTokens: 300,
                    responseMimeType: 'application/json'
                }
            })
        });

        if (!response.ok) {
            throw new Error(`Gemini API error: ${response.status}`);
        }

        const data = await response.json();
        const candidate = data.candidates?.[0];
        if (!candidate) {
            throw new Error('Gemini did not return a candidate answer');
        }
        
        const responseText = extractGeminiText(candidate).trim();
        if (!responseText) {
            throw new Error('Gemini returned an invalid response format');
        }
        
        // Parse JSON response
        let jsonText = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        const firstBrace = jsonText.indexOf('{');
        if (firstBrace > 0) {
            jsonText = jsonText.substring(firstBrace);
        }
        const lastBrace = jsonText.lastIndexOf('}');
        if (lastBrace >= 0 && lastBrace < jsonText.length - 1) {
            jsonText = jsonText.substring(0, lastBrace + 1);
        }
        
        const weatherData = JSON.parse(jsonText);
        
        // Validate required fields
        if (typeof weatherData.tempAvg === 'undefined' || 
            typeof weatherData.humidityAvg === 'undefined' ||
            typeof weatherData.rainfall === 'undefined') {
            throw new Error('Gemini did not return all required weather data');
        }
        
        return {
            tempAvg: parseFloat(weatherData.tempAvg).toFixed(1),
            tempMin: parseFloat(weatherData.tempMin || weatherData.tempAvg - 4).toFixed(1),
            tempMax: parseFloat(weatherData.tempMax || weatherData.tempAvg + 4).toFixed(1),
            humidityAvg: Math.round(parseFloat(weatherData.humidityAvg)),
            rainfall: parseFloat(weatherData.rainfall).toFixed(1),
            windSpeed: parseFloat(weatherData.windSpeed || 10).toFixed(1),
            condition: weatherData.condition || 'Partly cloudy',
            impact: weatherData.impact || 'Weather conditions are relatively optimal for plant growth',
            days: 7
        };
    } catch (error) {
        console.error('Error getting weather data from Gemini:', error);
        return null; // Return null to trigger fallback
    }
}

// Get estimated weather data based on location (fallback)
function getEstimatedWeatherData(latitude, longitude) {
    // Estimate weather based on location in Indonesia
    // Indonesia is tropical, so we can estimate based on latitude
    const isJava = latitude > -8 && latitude < -6;
    const isSumatra = latitude > -6 && latitude < 6;
    const isKalimantan = latitude > -4 && latitude < 7 && longitude > 108 && longitude < 119;
    const isSulawesi = latitude > -6 && latitude < 2 && longitude > 118 && longitude < 125;
    const isPapua = latitude > -10 && latitude < 0 && longitude > 130 && longitude < 141;
    
    // Estimate based on region
    let tempAvg = '28';
    let tempMin = '24';
    let tempMax = '32';
    let humidityAvg = 75;
    let rainfall = '50';
    let condition = 'Partly cloudy';
    let impact = 'Tropical weather conditions in Indonesia. Attention needed for rainy and dry seasons.';
    
    if (isJava || isSumatra) {
        tempAvg = '29';
        tempMin = '25';
        tempMax = '33';
        humidityAvg = 78;
        rainfall = '60';
        condition = 'Cerah dengan kemungkinan hujan sore';
    } else if (isKalimantan) {
        tempAvg = '28';
        tempMin = '24';
        tempMax = '32';
        humidityAvg = 82;
        rainfall = '80';
        condition = 'Lembab dengan hujan berkala';
    } else if (isSulawesi) {
        tempAvg = '30';
        tempMin = '26';
        tempMax = '34';
        humidityAvg = 75;
        rainfall = '40';
        condition = 'Cerah dengan angin sedang';
    } else if (isPapua) {
        tempAvg = '27';
        tempMin = '23';
        tempMax = '31';
        humidityAvg = 85;
        rainfall = '100';
        condition = 'Lembab dengan hujan sering';
    }
    
    return {
        tempAvg,
        tempMin,
        tempMax,
        humidityAvg,
        rainfall,
        windSpeed: '10',
        condition,
        impact,
        days: 7 // Estimated from last week
    };
}

// Export functions for potential module use
window.AgromettApp = {
    calculatePredictions,
    showNotification,
    updateWeatherData
};