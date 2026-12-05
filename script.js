
"use strict";

// ==========================================
// SMART CALCULATOR - TEJU
// ==========================================

const display = document.getElementById("display");
const expressionPreview = document.getElementById("expression-preview");
const displayStatus = document.getElementById("display-status");
const keypad = document.getElementById("keypad");

const historyList = document.getElementById("history-list");
const clearHistoryButton = document.getElementById("clear-history");
const themeToggle = document.getElementById("theme-toggle");
const themeIcon = document.getElementById("theme-icon");
const copyButton = document.getElementById("copy-result");
const toast = document.getElementById("toast");

const totalCalculations = document.getElementById("total-calculations");
const latestResult = document.getElementById("latest-result");
const currentDate = document.getElementById("current-date");

const HISTORY_KEY = "calculatorHistory";
const THEME_KEY = "calculatorTheme";
const MAX_HISTORY = 30;

let expression = "";
let currentResult = null;
let justCalculated = false;
let toastTimeout = null;

// ==========================================
// SAFE LOCAL STORAGE
// ==========================================

function readStorage(key, fallback) {
    try {
        const saved = localStorage.getItem(key);
        return saved === null ? fallback : JSON.parse(saved);
    } catch (error) {
        console.warn(`Could not read ${key} from storage.`, error);
        return fallback;
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (error) {
        console.warn(`Could not save ${key} to storage.`, error);
        showToast("Could not save data on this device.");
        return false;
    }
}

function getHistory() {
    const saved = readStorage(HISTORY_KEY, []);

    if (!Array.isArray(saved)) {
        return [];
    }

    return saved.filter(item =>
        item &&
        typeof item.expression === "string" &&
        typeof item.result === "number" &&
        Number.isFinite(item.result)
    ).slice(0, MAX_HISTORY);
}

let calculationHistory = getHistory();

// ==========================================
// NUMBER FORMATTING
// ==========================================

function formatNumber(number) {
    if (!Number.isFinite(number)) {
        return "Error";
    }

    const cleaned = Object.is(number, -0) ? 0 : number;

    return Number(cleaned.toPrecision(12)).toLocaleString("en-US", {
        maximumFractionDigits: 10,
        useGrouping: true
    });
}

function formatExpression(value) {
    return value
        .replace(/\*/g, " × ")
        .replace(/\//g, " ÷ ")
        .replace(/\+/g, " + ")
        .replace(/-/g, " − ")
        .replace(/%/g, "%");
}

function rawResult(number) {
    return String(Number(number.toPrecision(12)));
}

// ==========================================
// EXPRESSION PARSER
// No eval() or Function() is used.
// Supports +, -, *, /, brackets, decimals and %.
// ==========================================

function tokenize(input) {
    const tokens = [];
    let position = 0;

    while (position < input.length) {
        const remaining = input.slice(position);

        if (/^\s/.test(remaining)) {
            position++;
            continue;
        }

        const numberMatch = remaining.match(/^(?:\d+\.?\d*|\.\d+)/);

        if (numberMatch) {
            tokens.push({
                type: "number",
                value: Number(numberMatch[0])
            });

            position += numberMatch[0].length;
            continue;
        }

        const character = input[position];

        if ("+-*/()%".includes(character)) {
            tokens.push({
                type: character,
                value: character
            });

            position++;
            continue;
        }

        throw new Error("Invalid character in expression.");
    }

    return tokens;
}

function evaluateExpression(input) {
    const tokens = tokenize(input);
    let position = 0;

    if (tokens.length === 0) {
        throw new Error("Enter an expression.");
    }

    function peek() {
        return tokens[position];
    }

    function consume(type) {
        if (!peek() || peek().type !== type) {
            throw new Error("Invalid expression.");
        }

        return tokens[position++];
    }

    function parsePrimary() {
        const token = peek();

        if (!token) {
            throw new Error("Incomplete expression.");
        }

        if (token.type === "number") {
            position++;
            return token.value;
        }

        if (token.type === "(") {
            position++;

            const value = parseAddition();

            consume(")");

            return value;
        }

        throw new Error("Expected a number.");
    }

    function parsePostfix() {
        let value = parsePrimary();

        while (peek() && peek().type === "%") {
            position++;
            value = value / 100;
        }

        return value;
    }

    function parseUnary() {
        if (peek() && peek().type === "+") {
            position++;
            return parseUnary();
        }

        if (peek() && peek().type === "-") {
            position++;
            return -parseUnary();
        }

        return parsePostfix();
    }

    function parseMultiplication() {
        let value = parseUnary();

        while (
            peek() &&
            (peek().type === "*" || peek().type === "/")
        ) {
            const operator = tokens[position++].type;
            const nextValue = parseUnary();

            if (operator === "*") {
                value *= nextValue;
            } else {
                if (nextValue === 0) {
                    throw new Error("Cannot divide by zero.");
                }

                value /= nextValue;
            }
        }

        return value;
    }

    function parseAddition() {
        let value = parseMultiplication();

        while (
            peek() &&
            (peek().type === "+" || peek().type === "-")
        ) {
            const operator = tokens[position++].type;
            const nextValue = parseMultiplication();

            if (operator === "+") {
                value += nextValue;
            } else {
                value -= nextValue;
            }
        }

        return value;
    }

    const result = parseAddition();

    if (position !== tokens.length) {
        throw new Error("Check your brackets and operators.");
    }

    if (!Number.isFinite(result)) {
        throw new Error("Result is too large to calculate.");
    }

    return Object.is(result, -0) ? 0 : result;
}

// ==========================================
// DISPLAY
// ==========================================

function updateDisplay() {
    display.value = currentResult !== null
        ? formatNumber(currentResult)
        : expression
            ? expression
            : "0";

    expressionPreview.textContent = expression
        ? formatExpression(expression)
        : "Ready for your next calculation";

    displayStatus.textContent = justCalculated
        ? "Calculation complete"
        : expression
            ? "Expression in progress"
            : "Enter an expression";
}

function showError(message) {
    display.value = "Error";
    displayStatus.textContent = message;
    showToast(message);
}

// ==========================================
// CALCULATOR INPUT
// ==========================================

function insertValue(value) {
    const isNumber = /^\d$/.test(value);
    const isOperator = ["+", "-", "*", "/"].includes(value);

    if (justCalculated) {
        if (isNumber || value === "." || value === "(") {
            expression = "";
            currentResult = null;
        } else if (isOperator) {
            expression = rawResult(currentResult);
            currentResult = null;
        }

        justCalculated = false;
    }

    currentResult = null;

    const lastCharacter = expression.slice(-1);

    if (isNumber) {
        if (lastCharacter === ")") {
            expression += "*";
        }

        if (expression === "0") {
            expression = value;
        } else if (expression === "-0" && value !== "0") {
            expression = "-" + value;
        } else {
            expression += value;
        }

        updateDisplay();
        return;
    }

    if (value === ".") {
        const currentNumber = expression.match(/(\d*\.?\d*)$/);
        const numberPart = currentNumber ? currentNumber[0] : "";

        if (numberPart.includes(".")) {
            return;
        }

        if (!expression || ["+", "-", "*", "/", "("].includes(lastCharacter)) {
            expression += "0.";
        } else {
            expression += ".";
        }

        updateDisplay();
        return;
    }

    if (value === "(") {
        if (/\d|\)|%/.test(lastCharacter)) {
            expression += "*";
        }

        expression += "(";
        updateDisplay();
        return;
    }

    if (value === ")") {
        if (!expression || ["+", "-", "*", "/", "("].includes(lastCharacter)) {
            return;
        }

        const openCount = (expression.match(/\(/g) || []).length;
        const closeCount = (expression.match(/\)/g) || []).length;

        if (openCount > closeCount) {
            expression += ")";
            updateDisplay();
        }

        return;
    }

    if (value === "%") {
        if (/\d|\)|%/.test(lastCharacter)) {
            expression += "%";
            updateDisplay();
        }

        return;
    }

    if (isOperator) {
        if (!expression) {
            if (value === "-") {
                expression = "-";
                updateDisplay();
            }
            return;
        }

        if (lastCharacter === "(") {
            if (value === "-") {
                expression += "-";
                updateDisplay();
            }
            return;
        }

        if (["+", "-", "*", "/"].includes(lastCharacter)) {
            if (value === "-" && lastCharacter !== "-") {
                expression += "-";
            } else {
                expression = expression.slice(0, -1) + value;
            }
        } else {
            expression += value;
        }

        updateDisplay();
    }
}

function clearCalculator() {
    expression = "";
    currentResult = null;
    justCalculated = false;

    updateDisplay();
}

function deleteLastCharacter() {
    if (justCalculated) {
        clearCalculator();
        return;
    }

    expression = expression.slice(0, -1);
    currentResult = null;

    updateDisplay();
}

function toggleSign() {
    if (justCalculated && currentResult !== null) {
        expression = currentResult < 0
            ? rawResult(Math.abs(currentResult))
            : "-" + rawResult(currentResult);

        currentResult = null;
        justCalculated = false;

        updateDisplay();
        return;
    }

    if (!expression) {
        expression = "-";
        updateDisplay();
        return;
    }

    if (expression.startsWith("-(") && expression.endsWith(")")) {
        expression = expression.slice(2, -1);
    } else {
        expression = `-(${expression})`;
    }

    currentResult = null;
    justCalculated = false;

    updateDisplay();
}

// ==========================================
// CALCULATE AND SAVE
// ==========================================

function calculate() {
    if (!expression.trim()) {
        showToast("Enter a calculation first.");
        return;
    }

    try {
        const originalExpression = expression;
        const result = evaluateExpression(originalExpression);

        currentResult = result;
        justCalculated = true;

        calculationHistory.unshift({
            expression: originalExpression,
            result: result,
            timestamp: Date.now()
        });

        calculationHistory = calculationHistory.slice(0, MAX_HISTORY);

        writeStorage(HISTORY_KEY, calculationHistory);

        updateDisplay();
        renderHistory();
        updateStatistics();

        showToast("Calculation completed successfully.");
    } catch (error) {
        showError(error.message || "Invalid expression.");
    }
}

// ==========================================
// HISTORY
// ==========================================

function renderHistory() {
    historyList.innerHTML = "";

    if (calculationHistory.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-history";

        const icon = document.createElement("span");
        icon.className = "empty-icon";
        icon.textContent = "◷";

        const title = document.createElement("p");
        title.textContent = "No calculations yet";

        const description = document.createElement("span");
        description.textContent = "Your results will appear here.";

        empty.append(icon, title, description);
        historyList.appendChild(empty);
        return;
    }

    calculationHistory.forEach((item, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "history-item";
        button.setAttribute("aria-label", `Reuse calculation ${item.expression}`);

        const calculation = document.createElement("span");
        calculation.className = "history-expression";
        calculation.textContent = formatExpression(item.expression);

        const result = document.createElement("span");
        result.className = "history-result";
        result.textContent = `= ${formatNumber(item.result)}`;

        const time = document.createElement("span");
        time.className = "history-time";
        time.textContent = formatTime(item.timestamp);

        button.append(calculation, result, time);

        button.addEventListener("click", () => {
            expression = item.expression;
            currentResult = null;
            justCalculated = false;

            updateDisplay();
            showToast("Calculation loaded. Press = to calculate again.");
        });

        historyList.appendChild(button);
    });
}

function formatTime(timestamp) {
    if (!timestamp || !Number.isFinite(timestamp)) {
        return "Saved calculation";
    }

    return new Date(timestamp).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function clearHistory() {
    if (calculationHistory.length === 0) {
        showToast("Your history is already empty.");
        return;
    }

    const confirmed = window.confirm(
        "Are you sure you want to clear all calculation history?"
    );

    if (!confirmed) {
        return;
    }

    calculationHistory = [];

    writeStorage(HISTORY_KEY, calculationHistory);

    renderHistory();
    updateStatistics();

    showToast("Calculation history cleared.");
}

// ==========================================
// DASHBOARD STATISTICS
// ==========================================

function updateStatistics() {
    totalCalculations.textContent = calculationHistory.length;

    latestResult.textContent = calculationHistory.length
        ? formatNumber(calculationHistory[0].result)
        : "—";
}

// ==========================================
// THEME
// ==========================================

function applyTheme(theme) {
    const isLight = theme === "light";

    document.body.classList.toggle("light-theme", isLight);

    themeIcon.textContent = isLight ? "☾" : "☀";

    themeToggle.setAttribute(
        "aria-label",
        isLight ? "Switch to dark theme" : "Switch to light theme"
    );
}

function toggleTheme() {
    const newTheme = document.body.classList.contains("light-theme")
        ? "dark"
        : "light";

    applyTheme(newTheme);
    writeStorage(THEME_KEY, newTheme);
}

// ==========================================
// COPY RESULT
// ==========================================

async function copyResult() {
    let valueToCopy = null;

    if (currentResult !== null) {
        valueToCopy = rawResult(currentResult);
    } else if (expression) {
        try {
            valueToCopy = rawResult(evaluateExpression(expression));
        } catch (error) {
            showToast("Calculate a valid expression before copying.");
            return;
        }
    }

    if (valueToCopy === null) {
        showToast("There is no result to copy.");
        return;
    }

    try {
        await navigator.clipboard.writeText(valueToCopy);
        showToast("Result copied to clipboard.");
    } catch (error) {
        const temporaryInput = document.createElement("textarea");
        temporaryInput.value = valueToCopy;
        temporaryInput.style.position = "fixed";
        temporaryInput.style.opacity = "0";

        document.body.appendChild(temporaryInput);
        temporaryInput.select();

        const copied = document.execCommand("copy");
        temporaryInput.remove();

        showToast(copied ? "Result copied to clipboard." : "Copy was not available.");
    }
}

// ==========================================
// TOAST MESSAGE
// ==========================================

function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimeout);

    toastTimeout = setTimeout(() => {
        toast.classList.remove("show");
    }, 2300);
}

// ==========================================
// KEYBOARD SUPPORT
// ==========================================

document.addEventListener("keydown", event => {
    if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
    }

    const key = event.key;

    if (/^\d$/.test(key)) {
        insertValue(key);
        return;
    }

    if (["+", "-", "*", "/", "(", ")", ".", "%"].includes(key)) {
        event.preventDefault();
        insertValue(key);
        return;
    }

    if (key === "Enter" || key === "=") {
        event.preventDefault();
        calculate();
        return;
    }

    if (key === "Backspace") {
        event.preventDefault();
        deleteLastCharacter();
        return;
    }

    if (key === "Escape") {
        clearCalculator();
    }
});

// ==========================================
// BUTTON EVENTS
// ==========================================

keypad.addEventListener("click", event => {
    const button = event.target.closest("button");

    if (!button) {
        return;
    }

    const action = button.dataset.action;
    const value = button.dataset.value;

    if (action === "clear") {
        clearCalculator();
    } else if (action === "delete") {
        deleteLastCharacter();
    } else if (action === "equals") {
        calculate();
    } else if (action === "sign") {
        toggleSign();
    } else if (value !== undefined) {
        insertValue(value);
    }
});

clearHistoryButton.addEventListener("click", clearHistory);
themeToggle.addEventListener("click", toggleTheme);
copyButton.addEventListener("click", copyResult);

// ==========================================
// DATE
// ==========================================

function updateDate() {
    currentDate.textContent = new Date().toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric"
    });
}

// ==========================================
// INITIALIZE APP
// ==========================================

function initializeCalculator() {
    const savedTheme = readStorage(THEME_KEY, "dark");

    applyTheme(savedTheme === "light" ? "light" : "dark");

    renderHistory();
    updateStatistics();
    updateDate();
    updateDisplay();
}

initializeCalculator();
