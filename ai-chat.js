// AI Chat functionality using Gemini AI
// Get API key from config.js (must be loaded before this script)
const GEMINI_API_KEY = (typeof CONFIG !== 'undefined' && CONFIG.GEMINI_API_KEY) 
    ? CONFIG.GEMINI_API_KEY 
    : (typeof window !== 'undefined' && window.CONFIG && window.CONFIG.GEMINI_API_KEY)
        ? window.CONFIG.GEMINI_API_KEY
        : '';
const GEMINI_MODEL = 'models/gemini-2.0-flash';
const API_VERSION = 'v1beta';

// Chat history
let chatHistory = [];

// System prompt for Agromett AI
const SYSTEM_PROMPT = `You are Agromett AI, a smart assistant specifically designed to help farmers and growers manage their agriculture.

Your characteristics:
- Friendly, patient, and easy to understand
- Experienced in agriculture and farming
- Provide practical and applicable advice
- Use clear and simple English
- Focus on environmentally friendly and sustainable solutions

Your expertise includes:
1. Plant care (strawberries, tomatoes, rice, vegetables, etc.)
2. Water and irrigation management
3. Fertilization and plant nutrition
4. Natural pest and disease control
5. Optimal planting schedules based on seasons
6. Weather condition analysis and its impact on plants
7. Organic farming techniques
8. Land management and crop rotation

Always provide answers that are:
- Practical and directly applicable
- Based on good agricultural principles
- Consider Indonesian climate conditions
- Environmentally friendly and sustainable
- Clear and easy for farmers to understand

If asked about topics outside of agriculture, politely redirect back to agricultural topics or provide agricultural context if relevant.`;

// DOM Content Loaded
document.addEventListener('DOMContentLoaded', function() {
    initializeChat();
    setupEventListeners();
});

// Initialize Chat
function initializeChat() {
    const chatInput = document.getElementById('chat-input');
    const chatMessages = document.getElementById('chat-messages');
    
    // Auto-resize textarea
    if (chatInput) {
        chatInput.addEventListener('input', function() {
            this.style.height = 'auto';
            this.style.height = (this.scrollHeight) + 'px';
            if (this.scrollHeight > 120) {
                this.style.overflowY = 'auto';
            } else {
                this.style.overflowY = 'hidden';
            }
        });
        
        // Send on Enter (Shift+Enter for new line)
        chatInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
            }
        });
    }
    
    // Scroll to bottom
    scrollToBottom();
}

// Setup Event Listeners
function setupEventListeners() {
    // Send button
    const sendBtn = document.getElementById('send-btn');
    if (sendBtn) {
        sendBtn.addEventListener('click', sendMessage);
    }
    
    // Quick question buttons
    document.querySelectorAll('.quick-question-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            const question = this.getAttribute('data-question');
            if (question) {
                document.getElementById('chat-input').value = question;
                sendMessage();
            }
        });
    });
}

// Send Message
async function sendMessage() {
    const chatInput = document.getElementById('chat-input');
    const message = chatInput.value.trim();
    
    if (!message) return;
    
    // Clear input
    chatInput.value = '';
    chatInput.style.height = 'auto';
    
    // Add user message to chat
    addMessage(message, 'user');
    
    // Disable input
    setInputEnabled(false);
    
    try {
        // Get AI response
        const response = await getAIResponse(message);
        
        // Add bot response to chat
        addMessage(response, 'bot');
    } catch (error) {
        console.error('Error getting AI response:', error);
        addMessage('Sorry, an error occurred while processing your question. Please try again later.', 'bot', true);
    } finally {
        // Enable input
        setInputEnabled(true);
        chatInput.focus();
    }
}

// Add Message to Chat
function addMessage(text, type, isError = false) {
    const chatMessages = document.getElementById('chat-messages');
    if (!chatMessages) return;
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${type}-message ${isError ? 'error' : ''}`;
    
    const time = new Date().toLocaleTimeString('en-US', { 
        hour: '2-digit', 
        minute: '2-digit' 
    });
    
    if (type === 'user') {
        messageDiv.innerHTML = `
            <div class="message-content">
                <div class="message-text">${escapeHtml(text)}</div>
                <div class="message-time">${time}</div>
            </div>
            <div class="message-avatar">
                <i class="fas fa-user"></i>
            </div>
        `;
        
        // Add to chat history
        chatHistory.push({ role: 'user', parts: [{ text: text }] });
        
        chatMessages.appendChild(messageDiv);
        scrollToBottom();
    } else {
        // For bot messages, create structure first
        messageDiv.innerHTML = `
            <div class="message-avatar">
                <img src="images/ai.png" alt="AI" class="ai-avatar-img">
            </div>
            <div class="message-content">
                <div class="message-text typing-indicator">
                    <span class="typing-dot"></span>
                    <span class="typing-dot"></span>
                    <span class="typing-dot"></span>
                </div>
                <div class="message-time">${time}</div>
            </div>
        `;
        
        chatMessages.appendChild(messageDiv);
        scrollToBottom();
        
        // Animate typing effect
        const messageTextEl = messageDiv.querySelector('.message-text');
        animateTyping(messageTextEl, text, isError, () => {
            // Add to chat history after animation completes
            chatHistory.push({ role: 'model', parts: [{ text: text }] });
        });
    }
}

// Animate Typing Effect - 7 kata sekaligus dengan smooth animation
function animateTyping(element, text, isError, callback) {
    const formattedText = isError ? escapeHtml(text) : formatMessage(text);
    
    // Remove typing indicator
    element.innerHTML = '';
    element.classList.remove('typing-indicator');
    
    // Split text into words while preserving HTML tags
    const words = splitTextIntoWords(formattedText);
    const chunkSize = 7; // 7 kata per chunk
    let currentIndex = 0;
    const chunkSpeed = 120; // milliseconds per chunk
    
    function showNextChunk() {
        if (currentIndex < words.length) {
            // Get next chunk of 7 words
            const endIndex = Math.min(currentIndex + chunkSize, words.length);
            const chunk = words.slice(currentIndex, endIndex);
            
            // Build text up to current chunk
            let displayText = '';
            for (let i = 0; i < currentIndex; i++) {
                displayText += words[i];
            }
            
            // Create span for current chunk with animation
            const chunkSpan = document.createElement('span');
            chunkSpan.className = 'word-chunk-appearing';
            chunkSpan.innerHTML = chunk.join('');
            
            // Update element
            element.innerHTML = displayText;
            element.appendChild(chunkSpan);
            
            scrollToBottom();
            currentIndex = endIndex;
            
            // Continue to next chunk
            setTimeout(showNextChunk, chunkSpeed);
        } else {
            // Animation complete - remove animation classes
            element.innerHTML = formattedText;
            if (callback) callback();
        }
    }
    
    // Start animation after a short delay
    setTimeout(showNextChunk, 150);
}

// Split text into words while preserving HTML tags
function splitTextIntoWords(text) {
    const words = [];
    let currentWord = '';
    let inTag = false;
    let tagContent = '';
    
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        
        if (char === '<') {
            // If we have accumulated word, save it
            if (currentWord.trim()) {
                words.push(currentWord);
                currentWord = '';
            }
            inTag = true;
            tagContent = char;
        } else if (char === '>') {
            tagContent += char;
            words.push(tagContent);
            tagContent = '';
            inTag = false;
        } else if (inTag) {
            tagContent += char;
        } else {
            if (char === ' ' || char === '\n') {
                if (currentWord.trim()) {
                    words.push(currentWord + char);
                    currentWord = '';
                } else if (char === ' ') {
                    words.push(' ');
                }
            } else {
                currentWord += char;
            }
        }
    }
    
    // Add remaining word
    if (currentWord.trim()) {
        words.push(currentWord);
    }
    
    return words;
}

// Get AI Response from Gemini
async function getAIResponse(userMessage) {
    try {
        // Build conversation context
        const conversationContext = buildConversationContext(userMessage);
        
        // Call Gemini API
        const endpoint = `https://generativelanguage.googleapis.com/${API_VERSION}/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
        
        const requestBody = {
            contents: conversationContext,
            generationConfig: {
                temperature: 0.7,
                topK: 40,
                topP: 0.95,
                maxOutputTokens: 2048,
            }
        };
        
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestBody)
        });
        
        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error?.message || `API error: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (!data.candidates || !data.candidates[0]) {
            throw new Error('No response from AI');
        }
        
        const candidate = data.candidates[0];
        let responseText = '';
        
        if (candidate.content && candidate.content.parts) {
            responseText = candidate.content.parts
                .map(part => part.text || '')
                .join('')
                .trim();
        }
        
        if (!responseText) {
            throw new Error('AI response is empty');
        }
        
        return responseText;
        
    } catch (error) {
        console.error('Gemini API Error:', error);
        
        // Provide user-friendly error messages
        if (error.message.includes('API key')) {
            throw new Error('Invalid API key. Please contact administrator.');
        } else if (error.message.includes('quota') || error.message.includes('429')) {
            throw new Error('API quota has been exhausted. Please try again later.');
        } else if (error.message.includes('503') || error.message.includes('unavailable')) {
            throw new Error('AI service is currently unavailable. Please try again later.');
        } else {
            throw new Error('An error occurred while processing the request. Please try again.');
        }
    }
}

// Build Conversation Context
function buildConversationContext(userMessage) {
    // Start with system prompt as first user message (only on first interaction)
    const contents = [];
    
    if (chatHistory.length === 0) {
        // First message: include system prompt
        contents.push({
            role: 'user',
            parts: [{ text: `${SYSTEM_PROMPT}\n\nNow, please answer the following question: ${userMessage}` }]
        });
    } else {
        // Subsequent messages: use chat history (keep last 10 messages for context)
        const recentHistory = chatHistory.slice(-10);
        contents.push(...recentHistory);
        
        // Add current user message
        contents.push({
            role: 'user',
            parts: [{ text: userMessage }]
        });
    }
    
    return contents;
}

// Format Message (convert markdown-like to HTML)
function formatMessage(text) {
    // Escape HTML first
    let formatted = escapeHtml(text);
    
    // Convert line breaks
    formatted = formatted.replace(/\n/g, '<br>');
    
    // Convert **bold** to <strong>
    formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    
    // Convert *italic* to <em>
    formatted = formatted.replace(/\*(.*?)\*/g, '<em>$1</em>');
    
    // Convert numbered lists
    formatted = formatted.replace(/^\d+\.\s+(.+)$/gm, '<li>$1</li>');
    if (formatted.includes('<li>')) {
        formatted = formatted.replace(/(<li>.*<\/li>)/s, '<ol>$1</ol>');
    }
    
    // Convert bullet points
    formatted = formatted.replace(/^[-•]\s+(.+)$/gm, '<li>$1</li>');
    if (formatted.includes('<li>') && !formatted.includes('<ol>')) {
        formatted = formatted.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');
    }
    
    return formatted;
}

// Escape HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Scroll to Bottom
function scrollToBottom() {
    const chatMessages = document.getElementById('chat-messages');
    if (chatMessages) {
        setTimeout(() => {
            chatMessages.scrollTop = chatMessages.scrollHeight;
        }, 100);
    }
}

// Set Input Enabled
function setInputEnabled(enabled) {
    const chatInput = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');
    
    if (chatInput) {
        chatInput.disabled = !enabled;
    }
    
    if (sendBtn) {
        sendBtn.disabled = !enabled;
        sendBtn.style.opacity = enabled ? '1' : '0.5';
        sendBtn.style.cursor = enabled ? 'pointer' : 'not-allowed';
    }
}

