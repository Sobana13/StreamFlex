
// ===================================
// STREAMFLEX - MOVIE DATABASE
// ===================================

const movies = [
    {
        title: "Vikram",
        language: "Tamil",
        poster: "https://picsum.photos/seed/vikram/400/600"
    },
    {
        title: "Leo",
        language: "Tamil",
        poster: "https://picsum.photos/seed/leo/400/600"
    },
    {
        title: "Jailer",
        language: "Tamil",
        poster: "https://picsum.photos/seed/jailer/400/600"
    },
    {
        title: "Master",
        language: "Tamil",
        poster: "https://picsum.photos/seed/master/400/600"
    },
    {
        title: "Ponniyin Selvan",
        language: "Tamil",
        poster: "https://picsum.photos/seed/ponniyin/400/600"
    },

    {
        title: "RRR",
        language: "Telugu",
        poster: "https://picsum.photos/seed/rrr/400/600"
    },
    {
        title: "Pushpa",
        language: "Telugu",
        poster: "https://picsum.photos/seed/pushpa/400/600"
    },
    {
        title: "Salaar",
        language: "Telugu",
        poster: "https://picsum.photos/seed/salaar/400/600"
    },
    {
        title: "Baahubali",
        language: "Telugu",
        poster: "https://picsum.photos/seed/baahubali/400/600"
    },

    {
        title: "3 Idiots",
        language: "Hindi",
        poster: "https://picsum.photos/seed/idiots/400/600"
    },
    {
        title: "Dangal",
        language: "Hindi",
        poster: "https://picsum.photos/seed/dangal/400/600"
    },
    {
        title: "Jawan",
        language: "Hindi",
        poster: "https://picsum.photos/seed/jawan/400/600"
    },
    {
        title: "Pathaan",
        language: "Hindi",
        poster: "https://picsum.photos/seed/pathaan/400/600"
    },

    {
        title: "Drishyam",
        language: "Malayalam",
        poster: "https://picsum.photos/seed/drishyam/400/600"
    },
    {
        title: "Premam",
        language: "Malayalam",
        poster: "https://picsum.photos/seed/premam/400/600"
    },
    {
        title: "Bangalore Days",
        language: "Malayalam",
        poster: "https://picsum.photos/seed/bangalore/400/600"
    },
    {
        title: "Lucifer",
        language: "Malayalam",
        poster: "https://picsum.photos/seed/lucifer/400/600"
    },

    {
        title: "Avengers",
        language: "English",
        poster: "https://picsum.photos/seed/avengers/400/600"
    },
    {
        title: "Interstellar",
        language: "English",
        poster: "https://picsum.photos/seed/interstellar/400/600"
    },
    {
        title: "Inception",
        language: "English",
        poster: "https://picsum.photos/seed/inception/400/600"
    }
];


// ===================================
// HTML ELEMENTS
// ===================================

const movieGrid = document.getElementById("movieGrid");

const searchInput = document.getElementById("searchInput");

const searchBtn = document.getElementById("searchBtn");

const languageButtons = document.querySelectorAll(".language-btn");

const noResults = document.getElementById("noResults");

const videoModal = document.getElementById("videoModal");

const moviePlayer = document.getElementById("moviePlayer");

const videoTitle = document.getElementById("videoTitle");

const closeModal = document.getElementById("closeModal");

const menuToggle = document.getElementById("menuToggle");

const mobileMenu = document.getElementById("mobileMenu");

const searchStatus = document.getElementById("searchStatus");

const videoStatus = document.getElementById("videoStatus");


// ===================================
// FEATURE AVAILABILITY
// ===================================

function isMovieSearchEnabled() {
    return window.STREAMFLEX_FEATURES?.movieSearch !== false;
}

const movieSearchEnabled = isMovieSearchEnabled();

const posterFallback = "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600">' +
    '<rect width="400" height="600" fill="#292929"/>' +
    '<path d="M145 230h110v140H145zM165 250h70v100h-70z" fill="#555"/>' +
    '<text x="200" y="420" fill="#ccc" font-family="Arial, sans-serif" ' +
    'font-size="22" text-anchor="middle">Poster unavailable</text>' +
    '</svg>'
);


// ===================================
// CURRENT FILTER
// ===================================

let selectedLanguage = "All";


// ===================================
// DISPLAY MOVIES
// ===================================

function displayMovies(movieList) {

    if (!movieGrid) {
        return;
    }

    movieGrid.innerHTML = "";

    if (movieList.length === 0) {

        if (noResults) {
            noResults.style.display = "block";
        }

        return;

    }

    if (noResults) {
        noResults.style.display = "none";
    }

    movieList.forEach((movie) => {

        const movieCard = document.createElement("div");

        movieCard.classList.add("movie-card");

        movieCard.innerHTML = `

            <img
                src="${movie.poster || ""}"
                alt="${movie.title} poster"
                class="movie-poster"
                loading="lazy"
            >

            <div class="movie-info">

                <h3>${movie.title}</h3>

                <span class="movie-language">
                    ${movie.language}
                </span>

                <button class="watch-btn">
                    ▶ Watch Now
                </button>

            </div>

        `;

        const posterImage = movieCard.querySelector(".movie-poster");
        if (posterImage) {
            posterImage.addEventListener("error", () => {
                posterImage.src = posterFallback;
                posterImage.alt = movie.title + " poster unavailable";
                posterImage.classList.add("poster-fallback");
            }, { once: true });
        }

        // Watch button functionality

        const watchButton = movieCard.querySelector(".watch-btn");

        if (watchButton) {
            watchButton.addEventListener("click", () => {

                playMovie(movie);

            });
        }

        movieGrid.appendChild(movieCard);

    });

}


// ===================================
// SEARCH MOVIES
// ===================================

function searchMovies() {
    const searchText = movieSearchEnabled && searchInput
        ? searchInput.value.trim().toLowerCase()
        : "";

    const filteredMovies = movies.filter((movie) => {

        const matchesSearch =
            movie.title.toLowerCase().includes(searchText) ||
            movie.language.toLowerCase().includes(searchText);

        const matchesLanguage =
            selectedLanguage === "All" ||
            movie.language === selectedLanguage;

        return matchesSearch && matchesLanguage;

    });

    displayMovies(filteredMovies);

}


// Search button click
if (searchBtn) {
    searchBtn.addEventListener("click", (event) => {
        event.preventDefault();
        searchMovies();
    });
}

// Search while typing
if (searchInput) {
    searchInput.addEventListener("input", searchMovies);

// Search when pressing Enter
    searchInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            searchMovies();
        }
    });
}


// ===================================
// LANGUAGE FILTER
// ===================================

languageButtons.forEach((button) => {

    button.addEventListener("click", () => {

        // Remove active class from all buttons

        languageButtons.forEach((btn) => {

            btn.classList.remove("active");

        });

        // Activate selected button

        button.classList.add("active");

        // Get selected language

        selectedLanguage = button.dataset.language || "All";

        // Display filtered movies

        searchMovies();

    });

});


// ===================================
// VIDEO PLAYER
// ===================================

function playMovie(movie) {

    if (videoTitle) {
        videoTitle.textContent = "Now Playing: " + movie.title;
    }

    if (videoModal) {
        videoModal.classList.add("show");
    }

    if (document.body) {
        document.body.style.overflow = "hidden";
    }

    if (!moviePlayer || typeof moviePlayer.play !== "function") {
        showVideoFallback();
        return;
    }

    if (videoStatus) {
        videoStatus.hidden = true;
    }

    try {
        if (typeof moviePlayer.load === "function") {
            moviePlayer.load();
        }

        const playback = moviePlayer.play();
        if (playback && typeof playback.catch === "function") {
            playback.catch(showVideoFallback);
        }
    } catch {
        showVideoFallback();
    }
}

function showVideoFallback() {
    if (videoStatus) {
        videoStatus.hidden = false;
    }
}


// ===================================
// CLOSE VIDEO PLAYER
// ===================================

function closeVideo() {

    if (videoModal) {
        videoModal.classList.remove("show");
    }

    if (moviePlayer && typeof moviePlayer.pause === "function") {
        moviePlayer.pause();

        if (moviePlayer.readyState > 0) {
            moviePlayer.currentTime = 0;
        }
    }

    if (document.body) {
        document.body.style.overflow = "auto";
    }

}


// Close button

if (closeModal) {
    closeModal.addEventListener("click", closeVideo);
}


// Close when clicking outside video container

if (videoModal) {
    videoModal.addEventListener("click", (event) => {

        if (event.target === videoModal) {

            closeVideo();

        }

    });
}


// Close with Escape key

document.addEventListener("keydown", (event) => {

    if (event.key === "Escape" && videoModal && videoModal.classList.contains("show")) {

        closeVideo();

    }

});


// ===================================
// MOBILE MENU
// ===================================

if (menuToggle && mobileMenu) {
    menuToggle.addEventListener("click", () => {

        mobileMenu.classList.toggle("show");

    });
}


// Close mobile menu after clicking a link

if (mobileMenu) {
    mobileMenu.querySelectorAll("a").forEach((link) => {

        link.addEventListener("click", () => {

            mobileMenu.classList.remove("show");

        });
    });
}


// ===================================
// INITIALIZE WEBSITE
// ===================================

// Display all 20 movies when website loads
if (searchInput) {
    searchInput.disabled = !movieSearchEnabled;
}

if (searchBtn) {
    searchBtn.disabled = !movieSearchEnabled;
}

if (searchStatus) {
    searchStatus.hidden = movieSearchEnabled;
}

if (moviePlayer) {
    moviePlayer.addEventListener("error", showVideoFallback);
}

searchMovies();

console.log("Welcome to StreamFlex!");

console.log("Total movies:", movies.length);
