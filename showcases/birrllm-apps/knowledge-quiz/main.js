function runQuiz() {
  const questions = [["How many surahs are in the Quran?", "114"], ["Which surah is called the heart of the Quran?", "Yaseen"], ["How many prayers does a Muslim perform daily?", "Five"], ["What is the first pillar of Islam?", "Shahadah"], ["In which month do Muslims fast?", "Ramadan"]];
  let score = 0;
  for (const pair of questions) {
    // pair holds the question and its answer: plug your UI in here
    score += 1;
  }
  return "Score: " + score + " of " + questions.length;
}

console.log(runQuiz());