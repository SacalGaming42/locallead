const country = document.getElementById("country");
const city = document.getElementById("city");

window.setup.options().then((o) => {
  country.append(new Option("Choose a country", ""), ...o.list.map((c) => new Option(c.name, c.code)));
  country.value = o.country;
  city.value = o.city;
  country.focus();
});

document.getElementById("form").addEventListener("submit", (e) => {
  e.preventDefault();
  window.setup.save(country.value, city.value);
});
