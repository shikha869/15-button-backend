const axios = require("axios");
const fs = require("fs");

async function generateDogTryOn() {
  try {
    const response = await axios.post(
      "https://api.runware.ai/v1/image/generation",
      {
        model: "aceplusplus",
        parameters: {
          acePlusPlus: {
            inputImages: [
              fs.readFileSync("DogImage.png", { encoding: "base64" }) // Dog image
            ],
            inputCloths: [
              fs.readFileSync("Dog_cloth.png", { encoding: "base64" }) // Sweater image
            ]
          }
        }
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.RUNWARE_API_KEY}`, // set your API key
          "Content-Type": "application/json"
        }
      }
    );

    console.log("✅ Success! Generated Image URL:", response.data.data[0].url);
  } catch (error) {
    console.error("❌ Error:", error.response ? error.response.data : error.message);
  }
}

generateDogTryOn();
