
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


// ===================================
// CURRENT FILTER
// ===================================

let selectedLanguage = "All";


// ===================================
// DISPLAY MOVIES
// ===================================

function displayMovies(movieList) {

    movieGrid.innerHTML = "";

    if (movieList.length === 0) {

        noResults.style.display = "block";

        return;

    }

    noResults.style.display = "none";

    movieList.forEach((movie) => {

        const movieCard = document.createElement("div");

        movieCard.classList.add("movie-card");

        movieCard.innerHTML = `

            <img
                src="${movie.poster}"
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

        // Watch button functionality

        const watchButton = movieCard.querySelector(".watch-btn");

        watchButton.addEventListener("click", () => {

            playMovie(movie);

        });

        movieGrid.appendChild(movieCard);

    });

}


// ===================================
// SEARCH MOVIES
// ===================================

function searchMovies() {
    if (!window.STREAMFLEX_FEATURES.movieSearch) {
        movieGrid.innerHTML = "";
        searchInput.disabled = true;
        searchBtn.disabled = true;
        noResults.style.display = "block";
        noResults.textContent = "Movie Search is currently disabled.";
        return;
    }
    const searchText = searchInput.value
        .trim()
        .toLowerCase();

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
searchBtn.addEventListener("click", (event) => {
    event.preventDefault();
    searchMovies();
});

// Search while typing
searchInput.addEventListener("input", searchMovies);

// Search when pressing Enter
searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        searchMovies();
    }
});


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

        selectedLanguage = button.dataset.language;

        // Display filtered movies

        searchMovies();

    });

});


// ===================================
// VIDEO PLAYER
// ===================================

function playMovie(movie) {

    videoTitle.textContent = "Now Playing: " + movie.title;

    videoModal.classList.add("show");

    document.body.style.overflow = "hidden";

    moviePlayer.load();

    moviePlayer.play().catch(() => {

        console.log("Press play to start the demo video.");

    });

}


// ===================================
// CLOSE VIDEO PLAYER
// ===================================

function closeVideo() {

    videoModal.classList.remove("show");

    moviePlayer.pause();

    moviePlayer.currentTime = 0;

    document.body.style.overflow = "auto";

}


// Close button

closeModal.addEventListener("click", closeVideo);


// Close when clicking outside video container

videoModal.addEventListener("click", (event) => {

    if (event.target === videoModal) {

        closeVideo();

    }

});


// Close with Escape key

document.addEventListener("keydown", (event) => {

    if (event.key === "Escape") {

        closeVideo();

    }

});


// ===================================
// MOBILE MENU
// ===================================

menuToggle.addEventListener("click", () => {

    mobileMenu.classList.toggle("show");

});


// Close mobile menu after clicking a link

document.querySelectorAll(".mobile-menu a").forEach((link) => {

    link.addEventListener("click", () => {

        mobileMenu.classList.remove("show");

    });

});


// ===================================
// INITIALIZE WEBSITE
// ===================================

// Display all 20 movies when website loads

if (window.STREAMFLEX_FEATURES.movieSearch) {
    displayMovies(movies);
} else {
    movieGrid.innerHTML = "";
    searchInput.disabled = true;
    searchBtn.disabled = true;
    noResults.style.display = "block";
    noResults.textContent = "Movie Search is currently disabled.";
}

console.log("Welcome to StreamFlex!");

console.log("Total movies:", movies.length);
