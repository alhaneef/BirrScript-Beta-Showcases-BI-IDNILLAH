const ADHKAR = [["SubhaanALLAH", 33], ["AlhamduliLLAH", 33], ["ALLAHU AKBAR", 34]];

function morningAdhkar() {
  let total = 0;
  for (const pair of ADHKAR) {
    total += pair[1];
  }
  return "Morning dhikr total: " + total;
}

console.log(morningAdhkar());