const firebaseConfig = {
  apiKey: "AIzaSyA4tjJzRPmm2qdxp8nBBr4Eq2m8VMNPIt4",
  authDomain: "btvn-60023.firebaseapp.com",
  projectId: "btvn-60023",
  storageBucket: "btvn-60023.firebasestorage.app",
  messagingSenderId: "942475185662",
  appId: "1:942475185662:web:5db1eacebc2dab23cf84af",
  measurementId: "G-MHRJ41ZHLB"
};

(function () {
  const collectionName = "scores";
  const firebaseVersion = "12.19.0";

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Không thể tải Firebase SDK: ${src}`));
      document.head.appendChild(script);
    });
  }

  async function loadFirestore() {
    if (!window.firebase || !firebase.firestore) {
      await loadScript(`https://www.gstatic.com/firebasejs/${firebaseVersion}/firebase-app-compat.js`);
    }
    if (!firebase.firestore) {
      await loadScript(`https://www.gstatic.com/firebasejs/${firebaseVersion}/firebase-firestore-compat.js`);
    }

    const appName = "scoresLeaderboard";
    const app = firebase.apps.find(existingApp => existingApp.name === appName)
      || firebase.initializeApp(firebaseConfig, appName);
    return app.firestore().collection(collectionName);
  }

  function ensureElement(parent, selector, tagName, id, text) {
    let element = document.querySelector(selector);
    if (!element) {
      element = document.createElement(tagName);
      element.id = id;
      if (text) element.textContent = text;
      parent.appendChild(element);
    }
    return element;
  }

  function createLeaderboardUI() {
    let section = document.getElementById("leaderboard");
    if (!section) {
      section = document.createElement("section");
      section.id = "leaderboard";
      document.body.appendChild(section);
    }

    ensureElement(section, "#leaderboardTitle", "h2", "leaderboardTitle", "Bảng xếp hạng");
    const scoresList = ensureElement(section, "#scoresList", "ol", "scoresList");
    const emptyMessage = ensureElement(section, "#emptyMessage", "p", "emptyMessage", "Chưa có điểm nào được lưu.");
    const status = ensureElement(section, "#leaderboardMessage", "p", "leaderboardMessage");
    const saveStatus = ensureElement(section, "#leaderboardSaveMessage", "p", "leaderboardSaveMessage");
    const resultSection = document.getElementById("result") || section;
    const saveError = ensureElement(resultSection, "#leaderboardSaveError", "p", "leaderboardSaveError");
    const form = ensureElement(section, "#searchForm", "form", "searchForm");
    let searchInput = document.getElementById("usernameSearch");

    if (!searchInput) {
      const label = document.createElement("label");
      label.htmlFor = "usernameSearch";
      label.textContent = "Tìm điểm theo tên tài khoản";
      searchInput = document.createElement("input");
      searchInput.id = "usernameSearch";
      searchInput.name = "username";
      searchInput.type = "search";
      searchInput.maxLength = 30;
      searchInput.required = true;
      const searchButton = document.createElement("button");
      searchButton.type = "submit";
      searchButton.textContent = "Tìm điểm";
      form.append(label, searchInput, searchButton);
    }

    const searchMessage = ensureElement(section, "#searchMessage", "p", "searchMessage");
    const searchResults = ensureElement(section, "#searchResults", "ol", "searchResults");
    return { section, scoresList, emptyMessage, status, saveStatus, saveError, form, searchInput, searchMessage, searchResults };
  }

  function renderScores(list, scores) {
    list.replaceChildren();
    scores.forEach(item => {
      const entry = document.createElement("li");
      entry.textContent = `${item.name} — ${item.score} điểm${item.date ? ` (${item.date})` : ""}`;
      list.appendChild(entry);
    });
  }

  async function initialize() {
    const ui = createLeaderboardUI();
    let scoresCollection;
    try {
      scoresCollection = await loadFirestore();
    } catch (error) {
      console.error("Không thể kết nối Firestore:", error);
      ui.status.textContent = "Không thể kết nối Firestore. Vui lòng kiểm tra kết nối mạng.";
      document.addEventListener("click", event => {
        const target = event.target instanceof Element ? event.target : null;
        if (!target || !target.closest("#saveBtn")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        ui.saveError.textContent = "Không thể kết nối Firestore nên chưa lưu được điểm.";
      }, true);
      return;
    }

    window.saveScoreToFirestore = async function (username, score) {
      const name = typeof username === "string" ? username.trim().slice(0, 30) : "";
      const scoreValue = score === undefined || score === null ? "" : String(score).trim();
      const numericScore = Number(scoreValue);
      if (!name || !scoreValue || !Number.isFinite(numericScore) || numericScore < 0) {
        throw new Error("Tên tài khoản và điểm số không hợp lệ.");
      }

      const nameKey = name.toLocaleLowerCase("vi");
      const scoreDocument = scoresCollection.doc(encodeURIComponent(nameKey));
      return firebase.app("scoresLeaderboard").firestore().runTransaction(async transaction => {
        const existingScore = await transaction.get(scoreDocument);
        if (existingScore.exists && Number(existingScore.data().score) >= numericScore) {
          return false;
        }

        transaction.set(scoreDocument, {
          name,
          nameKey,
          score: numericScore,
          date: new Date().toLocaleDateString("vi-VN"),
          savedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        return true;
      });
    };

    window.searchFirestoreScores = async function (username) {
      const nameKey = String(username || "").trim().toLocaleLowerCase("vi");
      if (!nameKey) return [];
      const snapshot = await scoresCollection.where("nameKey", "==", nameKey).get();
      return snapshot.docs.map(doc => doc.data()).sort((a, b) => b.score - a.score);
    };

    scoresCollection.orderBy("score", "desc").limit(10).onSnapshot(snapshot => {
      const scores = snapshot.docs.map(doc => doc.data());
      renderScores(ui.scoresList, scores);
      ui.emptyMessage.hidden = scores.length > 0;
      ui.status.textContent = "";
    }, error => {
      console.error("Không thể cập nhật bảng xếp hạng:", error);
      ui.status.textContent = "Không thể tải bảng xếp hạng. Vui lòng thử lại sau.";
    });

    ui.form.addEventListener("submit", async event => {
      event.preventDefault();
      ui.searchResults.replaceChildren();
      ui.searchMessage.textContent = "Đang tìm điểm...";
      try {
        const scores = await window.searchFirestoreScores(ui.searchInput.value);
        renderScores(ui.searchResults, scores);
        ui.searchMessage.textContent = scores.length
          ? `Tìm thấy ${scores.length} kết quả.`
          : "Không tìm thấy tài khoản này.";
      } catch (error) {
        console.error("Không thể tìm điểm trên Firestore:", error);
        ui.searchMessage.textContent = "Không thể tìm điểm. Vui lòng thử lại.";
      }
    });

    const showBoardButton = document.getElementById("showBoardBtn");
    if (showBoardButton) {
      showBoardButton.addEventListener("click", () => {
        document.querySelectorAll("main > section").forEach(section => {
          section.hidden = section !== ui.section;
        });
        ui.section.hidden = false;
      });
    }

    document.addEventListener("click", async event => {
      const target = event.target instanceof Element ? event.target : null;
      const button = target && target.closest("#saveBtn");
      if (!button) return;

      const finalScore = document.getElementById("finalScore");
      if (!finalScore) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      const usernameInput = document.getElementById("username");
      const username = usernameInput ? usernameInput.value.trim() : window.prompt("Nhập tên tài khoản:");
      if (!username || !username.trim()) {
        ui.saveError.textContent = "Vui lòng nhập tên tài khoản.";
        return;
      }

      ui.saveError.textContent = "";
      button.disabled = true;
      ui.saveStatus.textContent = "Đang lưu điểm...";
      try {
        const savedAsBest = await window.saveScoreToFirestore(username, finalScore.textContent);
        ui.saveStatus.textContent = savedAsBest
          ? "Đã lưu điểm cao nhất của tài khoản."
          : "Điểm đã lưu trước đó cao hơn hoặc bằng điểm lần này.";
        document.querySelectorAll("main > section").forEach(section => {
          section.hidden = section !== ui.section;
        });
        ui.section.hidden = false;
      } catch (error) {
        console.error("Không thể lưu điểm lên Firestore:", error);
        ui.saveError.textContent = "Không thể lưu điểm. Vui lòng thử lại.";
      } finally {
        button.disabled = false;
      }
    }, true);

    const homeButton = document.getElementById("homeBtn");
    if (homeButton) {
      homeButton.addEventListener("click", () => {
        ui.section.hidden = true;
        const home = document.getElementById("home");
        if (home) home.hidden = false;
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();
