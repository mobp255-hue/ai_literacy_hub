class TranslationService {
    constructor() {
        // Multiple translation service options
        this.services = {
            google: this.translateWithGoogle.bind(this),
            deepl: this.translateWithDeepL.bind(this),
            libre: this.translateWithLibreTranslate.bind(this),
            mymemory: this.translateWithMyMemory.bind(this)
        };
        
        // Service priorities (fallback chain)
        this.servicePriority = ['google', 'deepl', 'libre', 'mymemory'];
        
        // API Keys (in production, use environment variables)
        this.apiKeys = {
            google: 'YOUR_GOOGLE_API_KEY',
            deepl: 'YOUR_DEEPL_API_KEY',
            libre: null // LibreTranslate is usually free
        };
        
        // Cache for translations
        this.cache = new Map();
        this.cacheDuration = 24 * 60 * 60 * 1000; // 24 hours
    }

    async translate(text, sourceLang = 'auto', targetLang = 'en', service = 'auto') {
        // Check cache first
        const cacheKey = `${sourceLang}-${targetLang}-${text}`;
        const cached = this.cache.get(cacheKey);
        
        if (cached && Date.now() - cached.timestamp < this.cacheDuration) {
            return {
                success: true,
                text: cached.text,
                source: cached.source,
                cached: true
            };
        }
        
        // Determine which service to use
        const servicesToTry = service === 'auto' 
            ? this.servicePriority 
            : [service];
        
        // Try services in order until one succeeds
        for (const serviceName of servicesToTry) {
            try {
                const result = await this.services[serviceName](text, sourceLang, targetLang);
                
                if (result.success) {
                    // Cache the result
                    this.cache.set(cacheKey, {
                        text: result.text,
                        source: serviceName,
                        timestamp: Date.now()
                    });
                    
                    // Save to database
                    await this.saveTranslationHistory(text, result.text, sourceLang, targetLang, serviceName);
                    
                    return {
                        ...result,
                        service: serviceName
                    };
                }
            } catch (error) {
                console.warn(`Service ${serviceName} failed:`, error.message);
                // Continue to next service
            }
        }
        
        // All services failed
        return {
            success: false,
            error: 'All translation services failed',
            text: text // Return original text as fallback
        };
    }

    async translateWithGoogle(text, sourceLang, targetLang) {
        if (!this.apiKeys.google) {
            throw new Error('Google API key not configured');
        }
        
        const url = `https://translation.googleapis.com/language/translate/v2?key=${this.apiKeys.google}`;
        
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                q: text,
                source: sourceLang === 'auto' ? '' : sourceLang,
                target: targetLang,
                format: 'text'
            })
        });
        
        const data = await response.json();
        
        if (data.error) {
            throw new Error(data.error.message);
        }
        
        return {
            success: true,
            text: data.data.translations[0].translatedText,
            detectedLanguage: data.data.translations[0].detectedSourceLanguage
        };
    }

    async translateWithDeepL(text, sourceLang, targetLang) {
        if (!this.apiKeys.deepl) {
            throw new Error('DeepL API key not configured');
        }
        
        const url = 'https://api-free.deepl.com/v2/translate';
        
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Authorization': `DeepL-Auth-Key ${this.apiKeys.deepl}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                text: [text],
                source_lang: sourceLang === 'auto' ? null : sourceLang.toUpperCase(),
                target_lang: targetLang.toUpperCase()
            })
        });
        
        const data = await response.json();
        
        return {
            success: true,
            text: data.translations[0].text,
            detectedLanguage: data.translations[0].detected_source_language
        };
    }

    async translateWithLibreTranslate(text, sourceLang, targetLang) {
        // Using public LibreTranslate instance
        const url = 'https://libretranslate.com/translate';
        
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                q: text,
                source: sourceLang === 'auto' ? '' : sourceLang,
                target: targetLang,
                format: 'text',
                api_key: '' // Some instances require API key
            })
        });
        
        const data = await response.json();
        
        if (data.error) {
            throw new Error(data.error);
        }
        
        return {
            success: true,
            text: data.translatedText,
            detectedLanguage: data.detectedLanguage?.language
        };
    }

    async translateWithMyMemory(text, sourceLang, targetLang) {
        // MyMemory Translation API (free tier)
        const encodedText = encodeURIComponent(text);
        const url = `https://api.mymemory.translated.net/get?q=${encodedText}&langpair=${sourceLang}|${targetLang}`;
        
        const response = await fetch(url);
        const data = await response.json();
        
        if (data.responseStatus !== 200) {
            throw new Error(data.responseData);
        }
        
        return {
            success: true,
            text: data.responseData.translatedText,
            match: data.match
        };
    }

    async detectLanguage(text) {
        try {
            // Try Google Translation API detection
            if (this.apiKeys.google) {
                const url = `https://translation.googleapis.com/language/translate/v2/detect?key=${this.apiKeys.google}`;
                
                const response = await fetch(url, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ q: text })
                });
                
                const data = await response.json();
                
                if (!data.error) {
                    return {
                        success: true,
                        language: data.data.detections[0][0].language,
                        confidence: data.data.detections[0][0].confidence
                    };
                }
            }
            
            // Fallback to simple detection based on character ranges
            return this.detectLanguageSimple(text);
            
        } catch (error) {
            console.error('Language detection failed:', error);
            return this.detectLanguageSimple(text);
        }
    }

    detectLanguageSimple(text) {
        // Simple language detection based on character ranges
        const languagePatterns = {
            'en': /[a-z]/i,
            'zh': /[\u4e00-\u9fff]/,
            'ja': /[\u3040-\u309f\u30a0-\u30ff]/,
            'ko': /[\uac00-\ud7af]/,
            'ar': /[\u0600-\u06ff]/,
            'ru': /[\u0400-\u04ff]/,
            'es': /[áéíóúñ]/i,
            'fr': /[àâçéèêëîïôûùüÿ]/i,
            'de': /[äöüß]/i
        };
        
        for (const [lang, pattern] of Object.entries(languagePatterns)) {
            if (pattern.test(text)) {
                return {
                    success: true,
                    language: lang,
                    confidence: 0.7
                };
            }
        }
        
        return {
            success: true,
            language: 'en', // Default to English
            confidence: 0.5
        };
    }

    async getSupportedLanguages() {
        return {
            'en': 'English',
            'es': 'Spanish',
            'fr': 'French',
            'de': 'German',
            'zh': 'Chinese',
            'ja': 'Japanese',
            'ko': 'Korean',
            'ar': 'Arabic',
            'ru': 'Russian',
            'pt': 'Portuguese',
            'it': 'Italian',
            'nl': 'Dutch',
            'sv': 'Swedish',
            'da': 'Danish',
            'no': 'Norwegian',
            'fi': 'Finnish',
            'pl': 'Polish',
            'tr': 'Turkish',
            'hi': 'Hindi',
            'th': 'Thai',
            'vi': 'Vietnamese'
        };
    }

    async saveTranslationHistory(original, translated, sourceLang, targetLang, service) {
        if (!authService.isAuthenticated()) return;
        
        try {
            await dbService.saveTranslation({
                originalText: original,
                translatedText: translated,
                sourceLanguage: sourceLang,
                targetLanguage: targetLang,
                serviceUsed: service,
                timestamp: Date.now()
            });
        } catch (error) {
            console.error('Error saving translation history:', error);
        }
    }

    getLanguageName(code) {
        const languages = {
            'auto': 'Auto Detect',
            'en': 'English',
            'es': 'Spanish',
            'fr': 'French',
            'de': 'German',
            'zh': 'Chinese',
            'ja': 'Japanese',
            'ko': 'Korean',
            'ar': 'Arabic',
            'ru': 'Russian',
            'pt': 'Portuguese',
            'it': 'Italian',
            'hi': 'Hindi',
            'tr': 'Turkish',
            'nl': 'Dutch',
            'sv': 'Swedish',
            'da': 'Danish',
            'no': 'Norwegian',
            'fi': 'Finnish',
            'pl': 'Polish',
            'th': 'Thai',
            'vi': 'Vietnamese'
        };
        
        return languages[code] || code.toUpperCase();
    }

    // Text-to-Speech
    async speakText(text, language = 'en') {
        if ('speechSynthesis' in window) {
            return new Promise((resolve, reject) => {
                const utterance = new SpeechSynthesisUtterance(text);
                
                // Set language
                utterance.lang = language;
                
                // Set voice based on language
                const voices = speechSynthesis.getVoices();
                const voice = voices.find(v => v.lang.startsWith(language)) || voices[0];
                
                if (voice) {
                    utterance.voice = voice;
                }
                
                utterance.rate = 1;
                utterance.pitch = 1;
                utterance.volume = 1;
                
                utterance.onend = () => resolve();
                utterance.onerror = (error) => reject(error);
                
                speechSynthesis.speak(utterance);
            });
        } else {
            throw new Error('Text-to-speech not supported');
        }
    }

    // Clear cache
    clearCache() {
        this.cache.clear();
    }

    // Get cache statistics
    getCacheStats() {
        return {
            size: this.cache.size,
            oldest: this.cache.size > 0 
                ? new Date(Math.min(...Array.from(this.cache.values()).map(v => v.timestamp)))
                : null,
            newest: this.cache.size > 0 
                ? new Date(Math.max(...Array.from(this.cache.values()).map(v => v.timestamp)))
                : null
        };
    }
}

// Initialize Translation Service
const translationService = new TranslationService();
window.translationService = translationService;
