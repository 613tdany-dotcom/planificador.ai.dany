// Fix: Add global window declaration for SpeechRecognition and saveAs
import { GoogleGenAI, Type, Chat } from "@google/genai";

declare global {
    interface Window {
        SpeechRecognition: any;
        webkitSpeechRecognition: any;
        saveAs: (blob: Blob, fileName:string) => void;
    }
}

// Interfaz para la estructura de un plan guardado
interface GradeConfig {
    nivel: string;
    grado: string;
    area: string;
}

interface SavedPlan {
    id: string; // The title/tema
    timestamp: number; // To show the date
    centroEducativo: string;
    docente: string;
    regionalDistrito: string;
    seccion: string;
    nivel: string;
    area: string;
    grado: string;
    tiempoNumero: string;
    tiempoUnidad: string;
    periodo: string;
    modalidad: string;
    multigradeGrados?: string[]; // Store selected grades for multigrade
    multigradePlanOrganization?: string; // Instructions for daily plan organization
    temaUnidad: string;
    metodologia: string;
    diasClase: string;
    duracionClase: string;
    
    // Contenido Estándar
    situacion: string;
    ejesTransversales: string;
    competenciasCombinadas: string;
    estrategias: string;
    conceptos: string;
    procedimientos: string;
    valores: string;
    actividadesEnsenanza: string;
    actividadesAprendizaje: string;
    actividadesEvaluacion: string;
    criteriosEvaluacion: string;
    indicadoresLogro: string;
    recursos: string;

    // Contenido Multigrado
    mgDescripcion: string;
    mgCantidadActividades: string;
    mgBloques: string;
    mgCompetencias: string;
    mgContenidosConceptuales: string;
    mgContenidosProcedimentales: string;
    mgContenidosActitudinales: string;
    mgSituacionAprendizaje: string;
    mgIndicadoresLogro: string;
    mgPapelografo: string;
    
    // Modelos de Plantilla
    modeloPlanUnidadHtml?: string;
    modeloPlanDiarioHtml?: string;

    // Contenido Generado
    rubricaEvaluacionJson: string; 
    planEvaluacionJson: string; 
    dailyPlansJson: string;
    dailyPlansRawHtml?: string; // For custom model generation
}

document.addEventListener('DOMContentLoaded', () => {
    // --- Progress Bar State ---
    let totalSteps = 0;
    let currentStep = 0;
    
    // Fix: Hoist displayMessage and its dependencies to be available at the top of the scope.
    const errorMessage = document.getElementById('error-message') as HTMLElement;
    const displayMessage = (message: string, type: 'info' | 'success' | 'error') => {
        errorMessage.textContent = message;
        errorMessage.classList.remove('text-red-400', 'text-green-400', 'text-blue-400', 'hidden');
        if (type === 'error') errorMessage.classList.add('text-red-400');
        else if (type === 'success') errorMessage.classList.add('text-green-400');
        else errorMessage.classList.add('text-blue-400');
        
        setTimeout(() => {
            errorMessage.classList.add('hidden');
        }, 5000);
    };

    if (!process.env.API_KEY) {
        displayMessage('La clave de API no está configurada. La aplicación no puede funcionar.', 'error');
        console.error("API_KEY environment variable is not set.");
        return;
    }
    
    const delay = (ms: number) => new Promise(res => setTimeout(res, ms));
    let isGenerationCancelled = false;
    let generatedDailyPlansData: any[] = []; // Store JSON data for daily plans
    let generatedDailyPlansRawHtml: string | null = null; // Store raw HTML for custom models
    let generatedUnitPlanRawHtml: string | null = null; // Store raw HTML for model-based unit plan
    let generatedRubricData: any | null = null;
    let generatedEvaluationPlanData: any | null = null;
    let secuenciaDidacticaContent: string = '';
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

    // --- Elementos del DOM ---
    // Fix: Cast DOM elements to their specific types
    const centroEducativoInput = document.getElementById('centro-educativo') as HTMLInputElement;
    const docenteInput = document.getElementById('docente') as HTMLInputElement;
    const regionalDistritoInput = document.getElementById('regional-distrito') as HTMLInputElement;
    const seccionInput = document.getElementById('seccion') as HTMLSelectElement;
    const nivelSelect = document.getElementById('nivel') as HTMLSelectElement;
    const areaSelect = document.getElementById('area') as HTMLSelectElement;
    const gradoSelect = document.getElementById('grado') as HTMLSelectElement;
    const tiempoNumeroSelect = document.getElementById('tiempo-numero') as HTMLSelectElement;
    const tiempoUnidadSelect = document.getElementById('tiempo-unidad') as HTMLSelectElement;
    const periodoSelect = document.getElementById('periodo') as HTMLSelectElement;
    const temaUnidadInput = document.getElementById('tema-unidad') as HTMLInputElement;
    const temaUnidadLabel = document.getElementById('tema-unidad-label') as HTMLLabelElement;
    const metodologiaTextarea = document.getElementById('metodologia') as HTMLTextAreaElement;
    const generarBtn = document.getElementById('generar-btn') as HTMLButtonElement;
    const detenerBtn = document.getElementById('detener-btn') as HTMLButtonElement;
    const btnText = document.getElementById('btn-text') as HTMLElement;
    const loadingSpinner = document.getElementById('loading-spinner') as HTMLElement;
    const speechBtns = document.querySelectorAll('.speech-btn, #consola-speech-btn');
    const diasClaseInput = document.getElementById('dias-clase') as HTMLInputElement;
    const duracionClaseSelect = document.getElementById('duracion-clase') as HTMLSelectElement;

    // --- Multigrade Elements ---
    const modalidadRadios = document.querySelectorAll<HTMLInputElement>('input[name="modalidad"]');
    const gradoSelectorContainer = document.getElementById('grado-selector-container') as HTMLElement;
    const multigradeGradosContainer = document.getElementById('multigrade-grados-container') as HTMLElement;
    const gradosCheckboxesWrapper = document.getElementById('grados-checkboxes-wrapper') as HTMLElement;
    const multigradePlanOrganizationTextarea = document.getElementById('multigrade-plan-organization') as HTMLTextAreaElement;
    const multigradeSequenceUpload = document.getElementById('multigrade-sequence-upload') as HTMLInputElement;

    // --- Sequence Analysis Elements ---
    const analizarSecuenciaBtn = document.getElementById('analizar-secuencia-btn') as HTMLButtonElement;
    const analizarBtnText = document.getElementById('analizar-btn-text') as HTMLElement;
    const analizarBtnSpinner = document.getElementById('analizar-btn-spinner') as HTMLElement;
    const analisisConsolaContainer = document.getElementById('analisis-consola-container') as HTMLElement;
    const consolaMensajes = document.getElementById('consola-mensajes') as HTMLElement;
    const consolaInput = document.getElementById('consola-input') as HTMLTextAreaElement;
    const consolaSendBtn = document.getElementById('consola-send-btn') as HTMLButtonElement;
    let sequenceAnalysisChat: Chat | null = null;
    let sequenceFileContent: { mimeType: string; data: string } | null = null;


    // Barra de progreso
    const progressContainer = document.getElementById('progress-container') as HTMLElement;
    const progressBar = document.getElementById('progress-bar') as HTMLElement;
    const progressText = document.getElementById('progress-text') as HTMLElement;

    // Asistente de Currículum
    const curriculumUpload = document.getElementById('curriculum-upload') as HTMLInputElement;
    const ejesTransversalesUpload = document.getElementById('ejes-transversales-upload') as HTMLInputElement;
    const optionalUploadsContainer = document.getElementById('optional-uploads-container') as HTMLElement;
    const curriculumTemaEspecificoInput = document.getElementById('curriculum-tema-especifico') as HTMLTextAreaElement;
    const modeloPlantillaConsola = document.getElementById('modelo-plantilla-consola') as HTMLElement;
    const modeloPlantillaDiario = document.getElementById('modelo-plantilla-diario') as HTMLElement;
    const modeloPlantillaInstrucciones = document.getElementById('modelo-plantilla-instrucciones') as HTMLTextAreaElement;
    const toggleDocsCheckbox = document.getElementById('toggle-docs') as HTMLInputElement;


    // Contenedores de contenido
    const standardContentWrapper = document.getElementById('standard-content-wrapper') as HTMLElement;
    const staticContentContainer = document.getElementById('static-content-container') as HTMLElement;
    const standardContentOverlay = document.getElementById('standard-content-overlay') as HTMLElement;
    const multigradeContentContainer = document.getElementById('multigrade-content-container') as HTMLElement;
    const modelBasedContentContainer = document.getElementById('model-based-content-container') as HTMLElement;
    const modelBasedOutput = document.getElementById('model-based-output') as HTMLElement;
    const extraGenerationSections = document.getElementById('extra-generation-sections') as HTMLElement;


    // Campos de contenido estándar
    const textareas: { [key: string]: HTMLTextAreaElement } = {
        situacion: document.getElementById('situacion') as HTMLTextAreaElement,
        ejesTransversales: document.getElementById('ejes-transversales') as HTMLTextAreaElement,
        competenciasCombinadas: document.getElementById('competencias-combinadas') as HTMLTextAreaElement,
        estrategias: document.getElementById('estrategias') as HTMLTextAreaElement,
        conceptos: document.getElementById('conceptos') as HTMLTextAreaElement,
        procedimientos: document.getElementById('procedimientos') as HTMLTextAreaElement,
        valores: document.getElementById('valores') as HTMLTextAreaElement,
        actividadesEnsenanza: document.getElementById('actividades-ensenanza') as HTMLTextAreaElement,
        actividadesAprendizaje: document.getElementById('actividades-aprendizaje') as HTMLTextAreaElement,
        actividadesEvaluacion: document.getElementById('actividades-evaluacion') as HTMLTextAreaElement,
        criteriosEvaluacion: document.getElementById('criterios-evaluacion') as HTMLTextAreaElement,
        indicadoresLogro: document.getElementById('indicadores-logro') as HTMLTextAreaElement,
        recursos: document.getElementById('recursos') as HTMLTextAreaElement,
    };
    // Campos de contenido multigrado
    const multigradeTextareas: { [key: string]: HTMLTextAreaElement } = {
        mgDescripcion: document.getElementById('mg-descripcion') as HTMLTextAreaElement,
        mgCantidadActividades: document.getElementById('mg-cantidad-actividades') as HTMLTextAreaElement,
        mgBloques: document.getElementById('mg-bloques') as HTMLTextAreaElement,
        mgCompetencias: document.getElementById('mg-competencias') as HTMLTextAreaElement,
        mgContenidosConceptuales: document.getElementById('mg-contenidos-conceptuales') as HTMLTextAreaElement,
        mgContenidosProcedimentales: document.getElementById('mg-contenidos-procedimentales') as HTMLTextAreaElement,
        mgContenidosActitudinales: document.getElementById('mg-contenidos-actitudinales') as HTMLTextAreaElement,
        mgSituacionAprendizaje: document.getElementById('mg-situacion-aprendizaje') as HTMLTextAreaElement,
        mgIndicadoresLogro: document.getElementById('mg-indicadores-logro') as HTMLTextAreaElement,
        mgPapelografo: document.getElementById('mg-papelografo') as HTMLTextAreaElement,
    };


    const planEvaluacionContainer = document.getElementById('plan-evaluacion-container') as HTMLElement;
    const rubricaEvaluacionContainer = document.getElementById('rubrica-evaluacion-container') as HTMLElement;
    const planesDiariosContainer = document.getElementById('planes-diarios-container') as HTMLElement;
    const planesDiariosPlaceholder = document.getElementById('planes-diarios-placeholder') as HTMLElement;

    const descargarWordBtn = document.getElementById('descargar-word-btn') as HTMLButtonElement;
    const borrarTodoBtn = document.getElementById('borrar-todo-btn') as HTMLButtonElement;
    const guardarPlanBtn = document.getElementById('guardar-plan-btn') as HTMLButtonElement;

    // Opciones de personalización
    const formatSelect = document.getElementById('format-select') as HTMLSelectElement;
    const themeSelect = document.getElementById('theme-select') as HTMLSelectElement;
    const fontSelect = document.getElementById('font-select') as HTMLSelectElement;
    const logoUpload = document.getElementById('logo-upload') as HTMLInputElement;
    const logoPreview = document.getElementById('logo-preview') as HTMLImageElement;
    const imagePreviewContainer = document.getElementById('image-preview-container') as HTMLElement;
    const removeImageBtn = document.getElementById('remove-image-btn') as HTMLButtonElement;
    const generarImagenBtn = document.getElementById('generar-imagen-btn') as HTMLButtonElement;
    const genImgText = document.getElementById('gen-img-text') as HTMLElement;
    const genImgSpinner = document.getElementById('gen-img-spinner') as HTMLElement;
    let uploadedLogoData: string | null = null;

    // Planes Guardados
    const planesGuardadosLista = document.getElementById('planes-guardados-lista') as HTMLElement;
    const noPlanesMsg = document.getElementById('no-planes-msg') as HTMLElement;
    const planGuardadoTemplate = document.getElementById('plan-guardado-template') as HTMLTemplateElement;

    const updateProgress = (percentage: number, message: string) => {
        const p = Math.max(0, Math.min(100, percentage));
        progressBar.style.width = `${p}%`;
        progressText.textContent = `${message} ${p}%`;
    };

    const showImagePreview = (imageData: string) => {
        logoPreview.src = imageData;
        logoPreview.classList.remove('hidden');
        imagePreviewContainer.classList.remove('hidden');
        removeImageBtn.classList.remove('hidden');
        uploadedLogoData = imageData;
    };

    const hideImagePreview = () => {
        logoPreview.src = '';
        logoPreview.classList.add('hidden');
        imagePreviewContainer.classList.add('hidden');
        removeImageBtn.classList.add('hidden');
        uploadedLogoData = null;
        logoUpload.value = ''; // Reset file input
    };
    
    // Helper para leer un archivo a base64 (Refactorizado)
    const readFileAsBase64 = (fileToRead: File): Promise<string> => {
        return new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const dataUrl = e.target?.result as string;
                if (!dataUrl) return reject(new Error(`No se pudo leer el archivo ${fileToRead.name}.`));
                resolve(dataUrl.split(',')[1]);
            };
            reader.onerror = () => reject(new Error(`Error al leer el archivo ${fileToRead.name}.`));
            reader.readAsDataURL(fileToRead);
        });
    };

    logoUpload.addEventListener('change', async (event) => {
        const file = (event.target as HTMLInputElement).files?.[0];
        if (file) {
            try {
                const base64Data = await readFileAsBase64(file);
                showImagePreview(`data:${file.type};base64,${base64Data}`);
            } catch (error) {
                displayMessage('Error al cargar la imagen.', 'error');
            }
        }
    });
    
    removeImageBtn.addEventListener('click', hideImagePreview);

    generarImagenBtn.addEventListener('click', async () => {
        const tema = temaUnidadInput.value.trim();
        const conceptos = textareas.conceptos.value.trim();

        if (!tema) {
            displayMessage('Por favor, ingresa el tema de la unidad para generar una imagen.', 'error');
            return;
        }
        
        generarImagenBtn.disabled = true;
        genImgText.classList.add('hidden');
        genImgSpinner.classList.remove('hidden');
        displayMessage('Generando una imagen para tu plan...', 'info');

        try {
            const promptText = `Ilustración educativa para un plan escolar sobre el tema "${tema}". Incluye elementos relacionados con los conceptos: ${conceptos || 'no especificados'}. Estilo de arte: vibrante, colorido, pintura digital. Enfoque: un tema central que represente visualmente el tópico de forma clara y atractiva para estudiantes.`;
            
            const response = await ai.models.generateImages({
                model: 'imagen-4.0-generate-001',
                prompt: promptText,
                config: { numberOfImages: 1 },
            });

            const base64Data = response.generatedImages[0]?.image.imageBytes;

            if (base64Data) {
                const imageUrl = `data:image/png;base64,${base64Data}`;
                showImagePreview(imageUrl);
                displayMessage('Imagen generada con éxito.', 'success');
            } else {
                throw new Error('No se encontraron datos de imagen en la respuesta.');
            }
        } catch (error: any) {
            console.error('Error al generar la imagen:', error);
            displayMessage(`Error al generar la imagen: ${error.message}.`, 'error');
        } finally {
            generarImagenBtn.disabled = false;
            genImgText.classList.remove('hidden');
            genImgSpinner.classList.add('hidden');
        }
    });

    // Áreas y grados por nivel
    const areasPorNivel: { [key: string]: string[] } = {
        'Inicial': ['Lengua Española', 'Matemática', 'Ciencias Sociales', 'Ciencias de la Naturaleza', 'Educación Artística', 'Educación Física', 'Formación Integral Humana y Religiosa', 'Lenguas Extranjeras (Francés)'],
        'Primario': ['Lengua Española', 'Matemática', 'Ciencias Sociales', 'Ciencias de la Naturaleza', 'Lenguas Extranjeras (Inglés)', 'Lenguas Extranjeras (Francés)', 'Educación Artística', 'Educación Física', 'Formación Integral Humana y Religiosa'],
        'Secundario': ['Lengua Española', 'Matemática', 'Ciencias Sociales', 'Ciencias de la Naturaleza', 'Lenguas Extranjeras (Inglés)', 'Lenguas Extranjeras (Francés)', 'Educación Artística', 'Educación Física', 'Formación Integral Humana y Religiosa']
    };

    const gradosPorNivel: { [key: string]: string[] } = {
        'Inicial': ['Maternal', 'Infantes', 'Párvulos', 'Prekínder', 'Kínder', 'Preprimario'],
        'Primario': ['1ro', '2do', '3ro', '4to', '5to', '6to'],
        'Secundario': ['1ro', '2do', '3ro', '4to', '5to', '6to']
    };

    const populateNivelOptions = () => {
        const nivelSeleccionado = nivelSelect.value;
        gradoSelect.innerHTML = '<option value="">Selecciona un grado</option>';
        areaSelect.innerHTML = '<option value="">Selecciona un área</option>';
        gradosCheckboxesWrapper.innerHTML = ''; // Limpiar checkboxes
    
        if (nivelSeleccionado) {
            gradoSelect.disabled = false;
            areaSelect.disabled = false;
    
            gradosPorNivel[nivelSeleccionado].forEach(grado => {
                // Para el dropdown de un solo grado
                const option = document.createElement('option');
                option.value = grado;
                option.textContent = grado;
                gradoSelect.appendChild(option);
    
                // Para los checkboxes de multigrado
                const checkboxWrapper = document.createElement('div');
                checkboxWrapper.className = 'flex items-center';
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.id = `grado-checkbox-${grado.replace(/\s/g, '-')}`;
                checkbox.name = 'multigrado-grados';
                checkbox.value = grado;
                checkbox.className = 'h-4 w-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500';
                
                const label = document.createElement('label');
                label.htmlFor = checkbox.id;
                label.textContent = grado;
                label.className = 'ml-2 block text-sm font-medium text-slate-700';
    
                checkboxWrapper.appendChild(checkbox);
                checkboxWrapper.appendChild(label);
                gradosCheckboxesWrapper.appendChild(checkboxWrapper);
            });
    
            areasPorNivel[nivelSeleccionado].forEach(area => {
                const option = document.createElement('option');
                option.value = area;
                option.textContent = area;
                areaSelect.appendChild(option);
            });
        } else {
            gradoSelect.disabled = true;
            areaSelect.disabled = true;
        }
    };
    nivelSelect.addEventListener('change', populateNivelOptions);

    // --- Logic for document uploads toggle ---
    toggleDocsCheckbox.addEventListener('change', () => {
        if (toggleDocsCheckbox.checked) {
            optionalUploadsContainer.classList.remove('max-h-0');
            optionalUploadsContainer.classList.add('max-h-[1000px]'); // Increased max-height for two editors
        } else {
            optionalUploadsContainer.classList.remove('max-h-[1000px]');
            optionalUploadsContainer.classList.add('max-h-0');
        }
    });

    // --- Logic for Rich Text Editors ---
    const setupRichTextEditor = (editorId: string) => {
        const editor = document.getElementById(editorId);
        if (!editor) return;

        const toolbar = editor.previousElementSibling;
        if (!toolbar || !toolbar.classList.contains('rich-text-toolbar')) return;

        toolbar.addEventListener('click', (e) => {
            const target = (e.target as HTMLElement).closest('button');
            if (target && target.dataset.command) {
                e.preventDefault();
                document.execCommand(target.dataset.command, false, undefined);
                editor.focus();
            }
        });
    };
    
    setupRichTextEditor('modelo-plantilla-consola');
    setupRichTextEditor('modelo-plantilla-diario');
    
    // --- Logic for Model-based Generation UI ---
    const updateModelUsageUI = () => {
        const isModelInUse = modeloPlantillaConsola.innerHTML.trim().length > 0;
        const standardContentGrid = staticContentContainer.querySelector('.grid') as HTMLElement;
        const standardTextareas = staticContentContainer.querySelectorAll('textarea');

        if (isModelInUse) {
            standardContentOverlay.classList.remove('hidden');
            standardTextareas.forEach(textarea => {
                textarea.disabled = true;
            });
            if(standardContentGrid) standardContentGrid.classList.add('opacity-50');
        } else {
            standardContentOverlay.classList.add('hidden');
            standardTextareas.forEach(textarea => {
                textarea.disabled = false;
            });
            if(standardContentGrid) standardContentGrid.classList.remove('opacity-50');
        }
    };

    modeloPlantillaConsola.addEventListener('input', updateModelUsageUI);


    // --- Multigrade Logic ---
    const updateUiForModalidad = (modalidad: string) => {
        const isMultigrade = modalidad === 'Multigrado';
        
        // Toggle grade selection UI
        multigradeGradosContainer.classList.toggle('hidden', !isMultigrade);
        gradoSelectorContainer.classList.toggle('hidden', isMultigrade);
        
        // Toggle main content sections
        multigradeContentContainer.classList.toggle('hidden', !isMultigrade);
        staticContentContainer.classList.toggle('hidden', isMultigrade);
        modelBasedContentContainer.classList.add('hidden'); // Always hide model-based on modality change
        standardContentWrapper.classList.remove('hidden');
        
        // Toggle optional uploads section wrapper
        document.getElementById('doc-uploads-wrapper')?.classList.toggle('hidden', isMultigrade);
        
        // Update labels, button text, and placeholders
        if (isMultigrade) {
            temaUnidadLabel.textContent = 'Secuencia:';
            btnText.textContent = 'Generar Secuencia';
            rubricaEvaluacionContainer.innerHTML = '<p class="text-slate-500">La rúbrica se generará automáticamente con la Secuencia Multigrado.</p>';
            planEvaluacionContainer.innerHTML = '<p class="text-slate-500">El plan de evaluación se generará automáticamente luego de la secuencia general.</p>';
        } else {
            temaUnidadLabel.textContent = 'Tema de la Unidad:';
            btnText.textContent = 'Generar Plan de Unidad';
            rubricaEvaluacionContainer.innerHTML = '<p class="text-slate-500">Se genera automáticamente con el Plan de Unidad...</p>';
            planEvaluacionContainer.innerHTML = '<p class="text-slate-500">Se genera automáticamente después del plan de unidad...</p>';
        }
        extraGenerationSections.classList.remove('hidden');
    };
    
    modalidadRadios.forEach(radio => {
        radio.addEventListener('change', (event) => {
            const target = event.target as HTMLInputElement;
            updateUiForModalidad(target.value);
        });
    });
    // --- End Multigrade Logic ---

    if ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window) {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        const recognition = new SpeechRecognition();
        recognition.lang = 'es-ES';
        recognition.continuous = false;
        recognition.interimResults = false;
        let currentTargetInput: HTMLInputElement | HTMLTextAreaElement | null = null;
        let isRecognizing = false; // Add state flag

        speechBtns.forEach(btn => {
            btn.addEventListener('click', (event) => {
                if (isRecognizing) {
                    recognition.stop();
                    return;
                }

                const targetId = (event.currentTarget as HTMLElement).dataset.target;
                if (targetId) {
                    currentTargetInput = document.getElementById(targetId) as HTMLInputElement | HTMLTextAreaElement;
                    try {
                         recognition.start();
                    } catch (e) {
                        console.error("Speech recognition could not be started:", e);
                        isRecognizing = false;
                    }
                }
            });
        });
        
        recognition.onstart = () => {
            isRecognizing = true;
            speechBtns.forEach(b => b.classList.remove('text-blue-400'));
            const activeButton = document.querySelector(`.speech-btn[data-target="${currentTargetInput?.id}"], #consola-speech-btn[data-target="${currentTargetInput?.id}"]`);
            activeButton?.classList.add('text-blue-400');
        };

        recognition.onresult = (event) => {
            if (currentTargetInput) currentTargetInput.value = event.results[0][0].transcript;
        };

        recognition.onerror = (event) => {
            if (event.error !== 'no-speech' && event.error !== 'aborted') {
                displayMessage(`Error de voz: ${event.error}`, 'error');
            }
             console.error(`Speech Recognition Error: ${event.error}`);
        };

        recognition.onend = () => {
            isRecognizing = false;
            speechBtns.forEach(b => b.classList.remove('text-blue-400'));
        };
    } else {
        speechBtns.forEach(btn => (btn as HTMLElement).style.display = 'none');
    }
    
    const cleanAIResponse = (text: string) => {
        if (!text) return '';
        let cleanedText = text;
        // Remove bold and italics
        cleanedText = cleanedText.replace(/\*\*(.*?)\*\*/g, '$1');
        cleanedText = cleanedText.replace(/\*(.*?)\*/g, '$1');
        // Remove markdown headings
        cleanedText = cleanedText.replace(/^#{1,6}\s/gm, '');
        // Remove markdown list markers (unordered and ordered)
        cleanedText = cleanedText.replace(/^[\s]*([*-]|\d+\.)[\s]*/gm, '');
        // Reduce multiple newlines
        cleanedText = cleanedText.replace(/\n{3,}/g, '\n\n');
        return cleanedText.trim();
    };

    const responseSchema = {
        type: Type.OBJECT,
        properties: {
            situacion: { type: Type.STRING, description: "Describe la situación de aprendizaje en un único párrafo conciso y bien redactado." },
            ejesTransversales: { type: Type.STRING, description: "Lista de ejes transversales." },
            competenciasCombinadas: { type: Type.STRING, description: "Genera EXACTAMENTE TRES pares de competencias como una única cadena de texto. Cada par debe seguir este formato estricto: '[Nombre Competencia Fundamental]: [Texto de la competencia específica]'. No incluyas guiones, números, o el título 'Competencias Fundamentales y Específicas del grado:'. Separa cada uno de los tres pares con un salto de línea. Por ejemplo: 'Comunicativa: Comunica sus ideas de manera apropiada...\\nPensamiento Lógico, Crítico y Creativo; Resolución de Problemas; Tecnológica y Científica: Produce textos específicos...\\nÉtica y Ciudadana; Desarrollo Personal y Espiritual; Ambiental y de la Salud: Expone de forma oral o escrita...'" },
            criteriosEvaluacion: { type: Type.STRING, description: "Lista de criterios de evaluación." },
            indicadoresLogro: { type: Type.STRING, description: "Lista de indicadores de logro." },
            estrategias: { type: Type.STRING, description: "Lista de estrategias de enseñanza y aprendizaje." },
            recursos: { type: Type.STRING, description: "Lista de recursos necesarios." },
            conceptos: { type: Type.STRING, description: "Lista de conceptos clave a tratar." },
            procedimientos: { type: Type.STRING, description: "Lista de procedimientos a seguir." },
            valores: { type: Type.STRING, description: "Lista de actitudes y valores a fomentar." },
            actividadesEnsenanza: { type: Type.STRING, description: "Lista detallada y numerada de actividades específicas que el docente realizará." },
            actividadesAprendizaje: { type: Type.STRING, description: "Lista detallada y numerada de actividades específicas que los estudiantes realizarán." },
            actividadesEvaluacion: { type: Type.STRING, description: "Lista detallada y numerada de actividades o instrumentos de evaluación." },
        },
        required: Object.keys(textareas)
    };

    const getModalidadPromptInstruction = (modalidad: string): string => {
        switch (modalidad) {
            case 'Multigrado':
                return `\n\nMUY IMPORTANTE: Este plan es para una clase multigrado. Adapta las actividades, estrategias y evaluación para que sean flexibles y puedan ser abordadas por estudiantes de diferentes grados/niveles de habilidad simultáneamente. Sugiere formas de agrupar a los estudiantes y diferenciar la instrucción.`;
            case 'Tanda Extendida':
                return `\n\nMUY IMPORTANTE: Este plan es para una jornada de tanda extendida. Incorpora actividades adicionales, proyectos a más largo plazo y momentos de refuerzo o talleres que aprovechen el tiempo extra disponible. Asegúrate de que el plan diario refleje una distribución de tiempo acorde a una jornada extendida.`;
            default: // Regular
                return '';
        }
    };
    
    const generatePlanFromFile = async (mainFile: File, ejesFile: File | undefined, tema: string, configs: GradeConfig[], dias: string, modalidad: string) => {
        const metodologia = metodologiaTextarea.value.trim();
        const temaEspecifico = curriculumTemaEspecificoInput.value.trim();
    
        const mainFileBase64 = await readFileAsBase64(mainFile);
        const mainFilePart = { inlineData: { mimeType: mainFile.type, data: mainFileBase64 } };


        // New logic for multigrade file parsing (doesn't use ejesFile)
        if (modalidad === 'Multigrado') {
            const multigradeFileSchema = {
                type: Type.OBJECT,
                properties: {
                    nombreSecuencia: { type: Type.STRING, description: "El nombre o título de la secuencia didáctica, ej: 'SECUENCIA 1: YO SOY'." },
                    descripcionSecuencia: { type: Type.STRING, description: "El párrafo completo de la 'Descripción de la secuencia'." },
                    cantidadActividades: { type: Type.STRING, description: "La 'Cantidad de actividades', ej: '14 (distribuidas en tres bloques)'." },
                    bloques: { type: Type.STRING, description: "El texto completo que describe los 'Bloques de la secuencia'." },
                    competencias: { type: Type.STRING, description: "El texto completo de las 'Competencias Fundamentales y Específicas', incluyendo las de Primer y Segundo Grado, con sus títulos correspondientes." },
                    contenidosConceptuales: { type: Type.STRING, description: "El texto completo de los 'Contenidos conceptuales'." },
                    contenidosProcedimentales: { type: Type.STRING, description: "El texto completo de los 'Contenidos procedimentales'." },
                    contenidosActitudinales: { type: Type.STRING, description: "El texto completo de los 'Contenidos de actitudes y valores'." },
                    situacionAprendizaje: { type: Type.STRING, description: "El párrafo completo de la 'Situación de aprendizaje'." },
                    indicadoresLogro: { type: Type.STRING, description: "El texto completo de los 'Indicadores de logro', incluyendo los de 1.er y 2.do Grado, con sus títulos correspondientes." },
                    papelografoAprendizajes: { type: Type.STRING, description: "El texto completo del 'PAPELÓGRAFO DE APRENDIZAJES'." },
                },
                required: ["nombreSecuencia", "descripcionSecuencia", "cantidadActividades", "bloques", "competencias", "contenidosConceptuales", "contenidosProcedimentales", "contenidosActitudinales", "situacionAprendizaje", "indicadoresLogro"]
            };

            const prompt = `Eres un experto en el currículo educativo Dominicano. Analiza el documento de planificación de secuencia didáctica adjunto. Extrae la información sección por sección tal como aparece en el documento y devuélvela en un objeto JSON que se ajuste al esquema proporcionado. Asegúrate de incluir el texto completo de cada sección solicitada.`;

            const response = await ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: [{ parts: [{ text: prompt }, mainFilePart] }],
                config: { responseMimeType: "application/json", responseSchema: multigradeFileSchema },
            });

            if (!response.text) throw new Error("La IA no pudo extraer el contenido del documento multigrado.");

            const contentJson = JSON.parse(response.text);

            // Fallback: If "papelógrafo de aprendizajes" is missing, generate it with AI.
            if (!contentJson.papelografoAprendizajes || contentJson.papelografoAprendizajes.trim() === '') {
                displayMessage('Papelógrafo no encontrado en el documento, generando con IA...', 'info');
                await delay(1000); // Brief pause

                const papelografoPrompt = `Eres un experto en el currículo educativo Dominicano para el nivel primario multigrado. Basado en la siguiente información de una secuencia didáctica, crea un 'PAPELÓGRAFO DE APRENDIZAJES'. El papelógrafo debe ser un resumen visual y textual de los aprendizajes clave que los estudiantes deben adquirir. Debe ser claro, conciso y motivador. Incluye los conceptos más importantes, las habilidades a desarrollar y las preguntas clave que guiarán el aprendizaje.

**Información de la Secuencia:**
- **Nombre:** ${contentJson.nombreSecuencia}
- **Competencias:** ${contentJson.competencias}
- **Indicadores de Logro:** ${contentJson.indicadoresLogro}
- **Situación de Aprendizaje:** ${contentJson.situacionAprendizaje}

Genera únicamente el texto detallado y bien estructurado para el papelógrafo de aprendizajes.`;

                const papelografoResponse = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: [{ parts: [{ text: papelografoPrompt }] }],
                });

                if (papelografoResponse.text) {
                    contentJson.papelografoAprendizajes = cleanAIResponse(papelografoResponse.text);
                } else {
                    contentJson.papelografoAprendizajes = "Error: No se pudo generar el Papelógrafo de Aprendizajes. Por favor, créalo manually.";
                }
            }
            
            // Creatively generate the learning situation
            displayMessage('Generando una situación de aprendizaje creativa y detallada...', 'info');
            await delay(1000);

            try {
                const situacionPrompt = `Eres un experto en pedagogía y currículo Dominicano para aulas multigrado. Basándote en la siguiente información de una secuencia didáctica, genera una 'Situación de Aprendizaje' creativa, relevante y concisa, presentada en un único párrafo bien redactado. La situación debe ser un escenario o problema del mundo real, atractivo para estudiantes de diferentes edades/grados que los motive a investigar y aprender, conectando claramente con las competencias y contenidos.

**Información de la Secuencia:**
- **Nombre:** ${contentJson.nombreSecuencia}
- **Competencias:** ${contentJson.competencias}
- **Indicadores de Logro:** ${contentJson.indicadoresLogro}
- **Contenidos:** ${contentJson.contenidosConceptuales}
- **Situación de Aprendizaje Original (para referencia, si existe):** ${contentJson.situacionAprendizaje || "No proporcionada en el documento."}

Genera únicamente el texto para la nueva, mejorada y concisa situación de aprendizaje.`;

                const situacionResponse = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: [{ parts: [{ text: situacionPrompt }] }],
                });

                if (situacionResponse.text) {
                    contentJson.situacionAprendizaje = cleanAIResponse(situacionResponse.text);
                } else {
                    throw new Error("La IA no devolvió contenido para la situación de aprendizaje.");
                }
            } catch (error: any) {
                console.error("Error al generar situación de aprendizaje creativa:", error);
                displayMessage('Error al generar situación de aprendizaje creativa, se usará la del documento si existe.', 'error');
                // The original from the document will be used as a fallback if it exists.
            }

            // Populate the multigrade fields
            temaUnidadInput.value = contentJson.nombreSecuencia || '';
            multigradeTextareas.mgDescripcion.value = contentJson.descripcionSecuencia || '';
            multigradeTextareas.mgCantidadActividades.value = contentJson.cantidadActividades || '';
            multigradeTextareas.mgBloques.value = contentJson.bloques || '';
            multigradeTextareas.mgCompetencias.value = contentJson.competencias || '';
            multigradeTextareas.mgContenidosConceptuales.value = contentJson.contenidosConceptuales || '';
            multigradeTextareas.mgContenidosProcedimentales.value = contentJson.contenidosProcedimentales || '';
            multigradeTextareas.mgContenidosActitudinales.value = contentJson.contenidosActitudinales || '';
            multigradeTextareas.mgSituacionAprendizaje.value = contentJson.situacionAprendizaje || '';
            multigradeTextareas.mgIndicadoresLogro.value = contentJson.indicadoresLogro || '';
            multigradeTextareas.mgPapelografo.value = contentJson.papelografoAprendizajes || '';


            secuenciaDidacticaContent = 'Generado desde documento.'; // Placeholder
            return; // Exit here after processing the special file
        }

        // --- Logic for Regular and Tanda Extendida ---
        const allParts: any[] = [{ text: '' }, mainFilePart];
        const modeloPlantilla = modeloPlantillaConsola.innerHTML.trim();
    
        if (ejesFile) {
            const ejesFileBase64 = await readFileAsBase64(ejesFile);
            const ejesFilePart = { inlineData: { mimeType: ejesFile.type, data: ejesFileBase64 } };
            allParts.push(ejesFilePart);
        }
    
        let textPrompt = '';
        if (configs.length === 1) { // Regular or Tanda Extendida
             const { nivel, grado, area } = configs[0];
            
            if (modeloPlantilla) {
                // Special logic for model-based generation
                const instruccionesModelo = modeloPlantillaInstrucciones.value.trim();
                textPrompt = `Eres un experto en diseño curricular Dominicano. Tu misión es generar un plan de unidad replicando un modelo proporcionado, siguiendo un proceso de dos pasos muy estricto.

**Paso 1: Análisis del Modelo (Tu proceso de pensamiento interno, no lo incluyas en la salida final)**
1.  Examina CUIDADOSAMENTE el texto del 'modelo de plantilla' proporcionado a continuación.
2.  Identifica TODOS sus componentes estructurales: encabezados, secciones, subsecciones, tablas (con sus columnas y filas exactas), listas, y el formato general (negritas, etc.).
3.  Crea un mapa mental interno de esta estructura. Esta es tu plantilla sagrada. NO DEBES DEVIARTE DE ELLA BAJO NINGUNA CIRCSTANCIA.

**Paso 2: Generación del Nuevo Plan (Esta es tu única salida)**
Ahora, usando la estructura que analizaste en el Paso 1, genera un nuevo plan de unidad.

**Modelo de Plantilla a seguir ESTRICTAMENTE:**
---INICIO DE LA PLANTILLA---
${modeloPlantilla}
---FIN DE LA PLANTILLA---

**Tarea Principal:**
Rellena la estructura idéntica del modelo con contenido nuevo extraído del 'Documento Principal (Currículo)'.

**Fuentes de Contenido:**
1.  **Estructura y Formato (OBLIGATORIO Y ESTRICTO):** El texto del 'Modelo de Plantilla' proporcionado arriba. Replica su diseño EXACTAMENTE.
2.  **Contenido para Rellenar:** El archivo 'Documento Principal (Currículo)'. Extrae de aquí la información para rellenar las secciones del modelo.

**Contexto del Nuevo Plan:**
-   **Tema General:** ${tema}
-   **Nivel, Grado, Área:** ${nivel}, ${grado}, ${area}
-   **Contenido Específico a Buscar en el Currículo:** '${temaEspecifico}'

**Instrucciones Adicionales del Usuario:** ${instruccionesModelo || "No se proporcionaron instrucciones adicionales."}

**Formato de Salida (MUY IMPORTANTE):**
El resultado debe ser un único bloque de texto. **NO uses JSON. NO incluyas ninguna explicación, prefacio o el texto del 'Paso 1'.** La salida debe ser ÚNICAMENTE el plan de unidad completo, formateado idénticamente al modelo que te proporcioné. Replica cada título, cada tabla y cada detalle de formato.`;
                
                allParts[0].text = textPrompt;
                const response = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: [{ parts: allParts }],
                });
                if (!response.text) {
                    throw new Error("La IA no generó el plan basado en el modelo.");
                }
                
                generatedUnitPlanRawHtml = response.text; // Store raw text
                modelBasedOutput.innerHTML = generatedUnitPlanRawHtml.replace(/\n/g, '<br>');
                standardContentWrapper.classList.add('hidden');
                modelBasedContentContainer.classList.remove('hidden');

                // Second AI call to silently populate textareas for other functions
                const extractionPrompt = `Analiza el siguiente plan de unidad completo que ha sido generado: \n\n---PLAN---\n${generatedUnitPlanRawHtml}\n\n---FIN PLAN---\n\nAhora, extrae la información clave de este plan y devuélvela como un objeto JSON que se ajuste al esquema proporcionado. Si una sección no se encuentra en el plan, déjala como un string vacío.`;
                
                const extractionResponse = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: [{ parts: [{ text: extractionPrompt }] }],
                    config: { responseMimeType: "application/json", responseSchema: responseSchema },
                });

                if (extractionResponse.text) {
                    const contentJson = JSON.parse(extractionResponse.text);
                    Object.keys(textareas).forEach(key => {
                        if (textareas[key] && contentJson[key]) {
                            textareas[key].value = contentJson[key];
                        } else if (textareas[key]) {
                            textareas[key].value = ''; // Clear if not found
                        }
                    });
                }
                
            } else {
                 // Original logic for curriculum file without model
                textPrompt = `Eres un asistente experto en el currículo educativo Dominicano. Tu tarea es analizar los documentos adjuntos para generar un plan de unidad completo y detallado.`;
                textPrompt += `\n\n**Documento Principal (Currículo):** Este es el documento base con el contenido curricular. Dentro de este documento, busca y enfócate en la sección, unidad o tema específico llamado '${temaEspecifico}'. Usa esta información para generar un plan de unidad para el tema general '${tema}', nivel '${nivel}', grado '${grado}', en el área curricular de '${area}'.`;
                
                if (ejesFile) {
                    textPrompt += `\n\n**Documento de Ejes Transversales:** Se ha adjuntado un documento específico para los 'Ejes Transversales'. DEBES usar EXCLUSIVAMENTE el contenido de este documento para completar el campo 'ejesTransversales' en la respuesta JSON.`;
                } else {
                    textPrompt += `\n\nGenera los 'Ejes Transversales' basándote en el contexto del tema y el currículo Dominicano.`
                }
                
                textPrompt += `\n\nLa respuesta DEBE ser un objeto JSON que siga el esquema proporcionado. Asegúrate de que cada campo (situacion, competencias, etc.) esté directamente relacionado con el tema, el grado y la información extraída de los documentos.`
                
                if (metodologia) {
                    textPrompt += `\n\n**Metodología de Enseñanza:** Además de la información de los documentos, el plan debe diseñarse utilizando la siguiente metodología: "${metodologia}". Integra este enfoque en las estrategias y actividades que generes.`;
                }
            
                if (modalidad === 'Tanda Extendida') {
                    textPrompt += getModalidadPromptInstruction(modalidad);
                }

                allParts[0].text = textPrompt;
                
                const response = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: [{ parts: allParts }],
                    config: { responseMimeType: "application/json", responseSchema: responseSchema },
                });

                if (!response.text) throw new Error("La IA no devolvió contenido del currículum.");
                const contentJson = JSON.parse(response.text);
                Object.keys(textareas).forEach(key => {
                    if (textareas[key] && contentJson[key]) {
                        textareas[key].value = contentJson[key];
                    }
                });
            }

        } else {
            throw new Error("Configuración de grado inválida para iniciar la generación desde archivo.");
        }
    
        secuenciaDidacticaContent = ''; // Reset before generating new one
    
        if (dias && parseInt(dias) > 0) {
            let sequencePrompt = '';
            if (configs.length === 1) {
                const { nivel, grado, area } = configs[0];
                sequencePrompt = `Actúa como un experto planificador educativo del sistema Dominicano para el nivel ${nivel}, grado ${grado}, en la asignatura de **${area}**. Basándote en el tema "${tema}", genera una secuencia didáctica **breve y concisa** para **${dias} días de clase**. Para cada día, proporciona solo un título o una frase corta que resuma el objetivo principal del día. El formato debe ser claro, día por día, usando títulos como "Día 1:", "Día 2:", etc.`;
            }

            if (sequencePrompt) {
                await delay(1000);
                const sequenceResponse = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: [{ parts: [{ text: sequencePrompt }] }],
                });
        
                if (sequenceResponse.text) {
                    secuenciaDidacticaContent = cleanAIResponse(sequenceResponse.text);
                } else {
                    secuenciaDidacticaContent = `Error: No se pudo generar el resumen de la secuencia didáctica para ${dias} días.`;
                }
            }
        }
    };
    
    const generatePlanFromScratch = async (tema: string, configs: GradeConfig[], dias: string, modalidad: string) => {
        const generationPromises = [];
        const metodologia = metodologiaTextarea.value.trim();
        let planPromise;
    
        if (modalidad === 'Multigrado' && configs.length > 0) {
            const multigradeGenerationSchema = {
                type: Type.OBJECT,
                properties: {
                    mgDescripcion: { type: Type.STRING, description: "Un único párrafo describiendo la secuencia didáctica." },
                    mgCantidadActividades: { type: Type.STRING, description: "Una estimación de la cantidad de actividades, ej: '14 (distribuidas en tres bloques)'." },
                    mgBloques: { type: Type.STRING, description: "Una descripción de los bloques temáticos. Para cada bloque, proporciona una descripción breve y la cantidad de actividades que contiene, en una sola línea por bloque. Ejemplo: 'Bloque 1: Conociéndonos - Contiene 5 actividades.'" },
                    mgCompetencias: { type: Type.STRING, description: "Lista completa de las Competencias Fundamentales y Específicas relevantes, adaptadas para los grados involucrados." },
                    mgContenidosConceptuales: { type: Type.STRING, description: "Lista completa de los contenidos conceptuales." },
                    mgContenidosProcedimentales: { type: Type.STRING, description: "Lista completa de los contenidos procedimentales." },
                    mgContenidosActitudinales: { type: Type.STRING, description: "Lista completa de los contenidos de actitudes y valores." },
                    mgSituacionAprendizaje: { type: Type.STRING, description: "Una situación de aprendizaje creativa, relevante y concisa, presentada en un único párrafo bien redactado para un aula multigrado." },
                    mgIndicadoresLogro: { type: Type.STRING, description: "Lista completa de los indicadores de logro, diferenciados por grado si es necesario." },
                    mgPapelografo: { type: Type.STRING, description: "El texto completo para un 'PAPELÓGRAFO DE APRENDIZAJES' que resuma los puntos clave de la secuencia." },
                },
                required: Object.keys(multigradeTextareas),
            };
            
            const gradosText = configs.map(c => c.grado).join(' y ');
            const nivel = configs[0].nivel;
            const area = configs[0].area;
    
            const multigradePrompt = `Eres un experto diseñador curricular para el sistema educativo Dominicano, especializado en aulas multigrado. Tu tarea es crear una secuencia didáctica completa desde cero.
    
    **Información Base:**
    - **Nombre de la Secuencia:** "${tema}"
    - **Nivel Educativo:** ${nivel}
    - **Grados Involucrados:** ${gradosText}
    - **Área Curricular:** ${area}
    - **Metodología sugerida (si aplica):** "${metodologia || 'Integrar enfoques activos y participativos, como el aprendizaje basado en proyectos o la indagación dialógica.'}"
    
    Basado en esta información, genera un objeto JSON detallado y coherente que contenga todos los componentes de la secuencia. Asegúrate de que las competencias, indicadores y actividades estén adaptados para ser trabajados simultáneamente por estudiantes de los diferentes grados mencionados. La situación de aprendizaje debe ser particularmente creativa y unificadora.`;
            
            planPromise = ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: [{ parts: [{ text: multigradePrompt }] }],
                config: {
                    responseMimeType: "application/json",
                    responseSchema: multigradeGenerationSchema,
                },
            });
    
        } else if (configs.length === 1) {
            const { nivel, grado, area } = configs[0];
            let planPrompt = `Actúa como un experto planificador educativo del sistema Dominicano para el nivel ${nivel}, grado ${grado}, en la asignatura de **${area}**. Basándote en el tema "${tema}", genera un plan de unidad completo y detallado. La respuesta DEBE ser un objeto JSON con la estructura definida.`;
            
            if (metodologia) {
                planPrompt += `\n\nMUY IMPORTANTE: El plan debe estar enfocado en la siguiente metodología de enseñanza: "${metodologia}". Asegúrate de que las estrategias y actividades reflejen este enfoque.`;
            }
    
            if (modalidad === 'Tanda Extendida') {
                planPrompt += getModalidadPromptInstruction(modalidad);
            }
    
            planPromise = ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: [{ parts: [{ text: planPrompt }] }],
                config: {
                    responseMimeType: "application/json",
                    responseSchema,
                },
            });
        } else {
            throw new Error("Configuración de grado inválida para iniciar la generación.");
        }
    
        generationPromises.push(planPromise);
    
        if (dias && parseInt(dias) > 0) {
            let sequencePrompt = '';
            if (modalidad === 'Multigrado' && configs.length > 0) {
                const groupsText = configs.map(c => `${c.grado} de ${c.nivel}`).join(' y ');
                sequencePrompt = `Actúa como un experto planificador educativo del sistema Dominicano para un aula multigrado con estudiantes de ${groupsText}. Basándote en el tema "${tema}", genera una secuencia didáctica **breve y concisa** para **${dias} días de clase**. Para cada día, proporciona solo un título o una frase corta que resuma el objetivo principal del día, considerando los diferentes niveles. El formato debe ser claro, día por día, usando títulos como "Día 1:", "Día 2:", etc.`;
            } else if (configs.length === 1) {
                const { nivel, grado, area } = configs[0];
                sequencePrompt = `Actúa como un experto planificador educativo del sistema Dominicano para el nivel ${nivel}, grado ${grado}, en la asignatura de **${area}**. Basándote en el tema "${tema}", genera una secuencia didáctica **breve y concisa** para **${dias} días de clase**. Para cada día, proporciona solo un título o una frase corta que resuma el objetivo principal del día. El formato debe ser claro, día por día, usando títulos como "Día 1:", "Día 2:", etc.`;
            }
    
            if (sequencePrompt) {
                const sequencePromise = ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: [{ parts: [{ text: sequencePrompt }] }],
                });
                generationPromises.push(sequencePromise);
            }
    
        } else {
            secuenciaDidacticaContent = '';
        }
    
        const responses = await Promise.all(generationPromises);
    
        const planResponse = responses[0];
        if (!planResponse.text) {
             throw new Error("La API no devolvió contenido para el plan.");
        }
    
        const contentJson = JSON.parse(planResponse.text);
    
        if (modalidad === 'Multigrado') {
            Object.keys(multigradeTextareas).forEach(key => {
                if (multigradeTextareas[key as keyof typeof multigradeTextareas]) {
                    multigradeTextareas[key as keyof typeof multigradeTextareas].value = contentJson[key] || '';
                }
            });
        } else {
            Object.keys(textareas).forEach(key => {
                if (textareas[key]) {
                    textareas[key].value = contentJson[key] || '';
                }
            });
        }
    
        if (responses.length > 1) {
            const sequenceResponse = responses[1];
            if(sequenceResponse.text) {
                secuenciaDidacticaContent = cleanAIResponse(sequenceResponse.text);
            } else {
                secuenciaDidacticaContent = "No se pudo generar el resumen de la secuencia didáctica.";
            }
        }
    }

    // --- Lógica del Plan de Evaluación ---

    const getNivelYCiclo = (nivel: string, grado: string): string => {
        if (nivel === 'Primario' || nivel === 'Secundario') {
            const gradoNum = parseInt(grado.replace(/[^0-9]/g, ''));
            const ciclo = (gradoNum >= 1 && gradoNum <= 3) ? 'Primer Ciclo' : 'Segundo Ciclo';
            return `${nivel}, ${ciclo}`;
        }
        return nivel;
    };
    
    const createEvaluationPlanHtml = (planData: any, nivel: string, grado: string, modalidad: string): string => {
        if (!planData) return '<p class="text-slate-500">No se pudo generar el plan de evaluación.</p>';
        
        const tema = temaUnidadInput.value;
        const competencia = getPrimeraCompetenciaEspecifica(textareas.competenciasCombinadas.value || multigradeTextareas.mgCompetencias.value);
        const indicadores = textareas.indicadoresLogro.value || multigradeTextareas.mgIndicadoresLogro.value;
        const criterios = textareas.criteriosEvaluacion.value || `Basado en los indicadores de logro y las competencias específicas de la secuencia.`;
    
        const { retroalimentacion, aspectoIndicador, evidencias, ponderacion, instrumentos } = planData;
    
        return `
            <div class="space-y-3 text-sm p-2">
                <h3 class="text-lg font-bold text-center text-blue-700 mb-2">Planificación de la Evaluación de las Competencias</h3>
                <table class="w-full text-sm mb-4 text-left">
                    <tbody>
                        <tr><td class="font-bold pr-2 py-1 w-1/4">Tema o unidad:</td><td class="py-1">${tema}</td></tr>
                        <tr><td class="font-bold pr-2 py-1">Centro Educativo:</td><td class="py-1">${centroEducativoInput.value}</td></tr>
                        <tr><td class="font-bold pr-2 py-1">Regional y Distrito:</td><td class="py-1">${regionalDistritoInput.value}</td></tr>
                        <tr><td class="font-bold pr-2 py-1">Docente:</td><td class="py-1">${docenteInput.value}</td></tr>
                        <tr><td class="font-bold pr-2 py-1">Asignatura:</td><td class="py-1">${areaSelect.value}</td></tr>
                        <tr><td class="font-bold pr-2 py-1">Grado(s):</td><td class="py-1">${grado}</td></tr>
                        <tr><td class="font-bold pr-2 py-1">Nivel y Ciclo:</td><td class="py-1">${modalidad === 'Multigrado' ? nivel : getNivelYCiclo(nivel, grado)}</td></tr>
                        <tr><td class="font-bold pr-2 py-1">Sección:</td><td class="py-1">${seccionInput.value}</td></tr>
                    </tbody>
                </table>
                <div class="border-t border-slate-200 pt-2 space-y-3">
                    <div><h4 class="font-semibold text-slate-700">Competencia específica del grado:</h4><p class="pl-2">${competencia.replace(/\n/g, '<br>')}</p></div>
                    <div><h4 class="font-semibold text-slate-700">Tipos de evaluación:</h4><p class="pl-2">Diagnóstica, Formativa (Retroalimentación), Sumativa.</p></div>
                    <div><h4 class="font-semibold text-slate-700">Evaluación según los participantes:</h4><p class="pl-2">Autoevaluación, Coevaluación, Heteroevaluación.</p></div>
                    <div><h4 class="font-semibold text-slate-700">Retroalimentación:</h4><p class="pl-2">${retroalimentacion.replace(/\n/g, '<br>')}</p></div>
                    <div><h4 class="font-semibold text-slate-700">Indicador(es) de logro del grado:</h4><p class="pl-2">${indicadores.replace(/\n/g, '<br>')}</p></div>
                    <div><h4 class="font-semibold text-slate-700">Criterio(s) de la competencia específica:</h4><p class="pl-2">${criterios.replace(/\n/g, '<br>')}</p></div>
                    <div><h4 class="font-semibold text-slate-700">Aspecto del Indicador:</h4><p class="pl-2">${aspectoIndicador.replace(/\n/g, '<br>')}</p></div>
                    <div><h4 class="font-semibold text-slate-700">Evidencias:</h4><p class="pl-2">${evidencias.split(',').map((e:string) => `- ${e.trim()}`).join('<br>')}</p></div>
                    <div><h4 class="font-semibold text-slate-700">Ponderación (Puntuación):</h4><p class="pl-2">${ponderacion}</p></div>
                    <div><h4 class="font-semibold text-slate-700">Instrumento(s) anexos:</h4><p class="pl-2">${instrumentos}</p></div>
                </div>
            </div>`;
    };

    const getPrimeraCompetenciaEspecifica = (competencias: string): string => {
        if (!competencias) return 'No especificada';
        const lineas = competencias.split('\n');
        for (const linea of lineas) {
            if (linea.includes(':')) {
                return linea.split(':').slice(1).join(':').trim();
            }
        }
        return competencias.split('\n')[0] || 'No especificada';
    };

    const generateAndDisplayEvaluationPlan = async (): Promise<void> => {
        try {
            const competencia = getPrimeraCompetenciaEspecifica(textareas.competenciasCombinadas.value);
            const indicadores = textareas.indicadoresLogro.value;
            const criterios = textareas.criteriosEvaluacion.value;
            const tema = temaUnidadInput.value;
            const nivel = nivelSelect.value;
            const grado = gradoSelect.value;
            const modalidad = document.querySelector<HTMLInputElement>('input[name="modalidad"]:checked')?.value || 'Regular';

            if (!competencia || !indicadores || !criterios || !tema) {
                generatedEvaluationPlanData = null;
                planEvaluacionContainer.innerHTML = '<p class="text-slate-500">Completa los campos de competencias, indicadores, criterios y tema para generar el plan de evaluación.</p>';
                return;
            }

            const prompt = `Como experto en evaluación educativa del sistema Dominicano para el nivel ${nivel}, grado ${grado}, y basándote en la siguiente información, crea un plan de evaluación detallado.

- **Tema:** ${tema}
- **Competencia Específica Clave:** ${competencia}
- **Indicadores de Logro:** ${indicadores}
- **Criterios de Evaluación:** ${criterios}

Genera un objeto JSON con las siguientes claves: "retroalimentacion" (estrategias de retroalimentación), "aspectoIndicador" (un aspecto clave del indicador a evaluar), "evidencias" (una lista separada por comas de posibles evidencias), "ponderacion" (una puntuación sugerida), y "instrumentos" (instrumentos de evaluación sugeridos).`;

            const response = await ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: [{ parts: [{ text: prompt }] }],
                config: {
                    responseMimeType: "application/json",
                    responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                            retroalimentacion: { type: Type.STRING },
                            aspectoIndicador: { type: Type.STRING },
                            evidencias: { type: Type.STRING },
                            ponderacion: { type: Type.STRING },
                            instrumentos: { type: Type.STRING },
                        },
                        required: ["retroalimentacion", "aspectoIndicador", "evidencias", "ponderacion", "instrumentos"]
                    }
                }
            });

            if (!response.text) {
                throw new Error("La IA no generó el plan de evaluación.");
            }
            
            generatedEvaluationPlanData = JSON.parse(response.text);
            planEvaluacionContainer.innerHTML = createEvaluationPlanHtml(generatedEvaluationPlanData, nivel, grado, modalidad);

        } catch (error: any) {
            console.error("Error generando plan de evaluación:", error);
            planEvaluacionContainer.innerHTML = `<p class="text-red-500">Error al generar plan de evaluación: ${error.message}</p>`;
            generatedEvaluationPlanData = null;
        }
    };

    const generateMultigradeEvaluationPlan = async (): Promise<void> => {
        try {
            const tema = temaUnidadInput.value;
            const nivel = nivelSelect.value;
            const checkedGrades = document.querySelectorAll<HTMLInputElement>('input[name="multigrado-grados"]:checked');
            const gradosText = Array.from(checkedGrades).map(cb => cb.value).join(' y ');

            const competencia = getPrimeraCompetenciaEspecifica(multigradeTextareas.mgCompetencias.value);
            const indicadores = multigradeTextareas.mgIndicadoresLogro.value;

            if (!competencia || !indicadores || !tema) {
                generatedEvaluationPlanData = null;
                planEvaluacionContainer.innerHTML = '<p class="text-slate-500">Completa los campos de la secuencia (competencias, indicadores, tema) para generar el plan de evaluación.</p>';
                return;
            }

            const prompt = `Como experto en evaluación educativa del sistema Dominicano para un aula multigrado en el nivel ${nivel} con los grados ${gradosText}, y basándote en la siguiente información de una secuencia didáctica, crea un plan de evaluación detallado.

- **Tema de la Secuencia:** ${tema}
- **Competencia Específica Clave:** ${competencia}
- **Indicadores de Logro:** ${indicadores}

Genera un objeto JSON con las siguientes claves: "retroalimentacion" (estrategias de retroalimentación flexibles para diferentes niveles), "aspectoIndicador" (un aspecto clave de un indicador que pueda ser observado en todos los grados), "evidencias" (una lista separada por comas de posibles evidencias que los estudiantes pueden producir), "ponderacion" (una puntuación sugerida), y "instrumentos" (instrumentos de evaluación sugeridos, como rúbricas o listas de cotejo, adaptados para multigrado).`;

            const response = await ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: [{ parts: [{ text: prompt }] }],
                config: {
                    responseMimeType: "application/json",
                    responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                            retroalimentacion: { type: Type.STRING },
                            aspectoIndicador: { type: Type.STRING },
                            evidencias: { type: Type.STRING },
                            ponderacion: { type: Type.STRING },
                            instrumentos: { type: Type.STRING },
                        },
                        required: ["retroalimentacion", "aspectoIndicador", "evidencias", "ponderacion", "instrumentos"]
                    }
                }
            });

            if (!response.text) {
                throw new Error("La IA no generó el plan de evaluación multigrado.");
            }
            
            generatedEvaluationPlanData = JSON.parse(response.text);
            const modalidad = 'Multigrado';
            planEvaluacionContainer.innerHTML = createEvaluationPlanHtml(generatedEvaluationPlanData, nivel, gradosText, modalidad);

        } catch (error: any) {
            console.error("Error generando plan de evaluación multigrado:", error);
            planEvaluacionContainer.innerHTML = `<p class="text-red-500">Error al generar plan de evaluación multigrado: ${error.message}</p>`;
            generatedEvaluationPlanData = null;
        }
    };


    const createRubricHtml = (rubricData: any): string => {
        if (!rubricData || !rubricData.criterios || rubricData.criterios.length === 0) {
            return '<p class="text-slate-500">No se pudo generar la rúbrica de evaluación.</p>';
        }

        const niveles = rubricData.niveles || ['Logrado', 'En Proceso', 'Iniciado'];
        let tableHtml = `<table class="w-full text-sm border-collapse border border-slate-300">
            <thead>
                <tr class="bg-slate-200">
                    <th class="border border-slate-300 p-2 font-bold text-slate-700">Criterio de Evaluación</th>`;
        
        niveles.forEach((nivel: string) => {
            tableHtml += `<th class="border border-slate-300 p-2 font-bold text-slate-700">${nivel}</th>`;
        });

        tableHtml += `</tr></thead><tbody>`;

        rubricData.criterios.forEach((criterio: any) => {
            tableHtml += `<tr>
                <td class="border border-slate-300 p-2 font-semibold">${criterio.descripcion}</td>`;
            niveles.forEach((nivel: string) => {
                const descriptor = criterio.descriptores.find((d: any) => d.nivel === nivel);
                tableHtml += `<td class="border border-slate-300 p-2">${descriptor ? descriptor.detalle : ''}</td>`;
            });
            tableHtml += `</tr>`;
        });

        tableHtml += `</tbody></table>`;
        return tableHtml;
    };

    const rubricSchema = {
        type: Type.OBJECT,
        properties: {
            niveles: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
            },
            criterios: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        descripcion: { type: Type.STRING },
                        descriptores: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    nivel: { type: Type.STRING },
                                    detalle: { type: Type.STRING }
                                },
                                required: ["nivel", "detalle"]
                            }
                        }
                    },
                    required: ["descripcion", "descriptores"]
                }
            }
        },
        required: ["niveles", "criterios"]
    };

    const generateAndDisplayRubric = async (): Promise<void> => {
        try {
            const tema = temaUnidadInput.value;
            const indicadores = textareas.indicadoresLogro.value;
            const criterios = textareas.criteriosEvaluacion.value;
            const nivel = nivelSelect.value;
            const grado = gradoSelect.value;
            
            if (!indicadores || !criterios) {
                generatedRubricData = null;
                rubricaEvaluacionContainer.innerHTML = '<p class="text-slate-500">Completa los campos de indicadores y criterios para generar la rúbrica.</p>';
                return;
            }

            const prompt = `Como experto en evaluación por competencias del sistema educativo Dominicano para el nivel ${nivel}, grado ${grado}, crea una rúbrica de evaluación detallada basada en el tema "${tema}".

**Indicadores de Logro:**
${indicadores}

**Criterios de Evaluación:**
${criterios}

Genera un objeto JSON que represente la rúbrica. El JSON debe tener dos claves principales: "niveles" (un array de strings con tres niveles de desempeño, por ejemplo: ["Logrado", "En Proceso", "Iniciado"]) y "criterios" (un array de objetos). Cada objeto en "criterios" debe tener una clave "descripcion" (el texto del criterio) y una clave "descriptores" (un array de objetos, donde cada objeto tiene "nivel" y "detalle" que describe el desempeño esperado para ese nivel).`;

            const response = await ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: [{ parts: [{ text: prompt }] }],
                config: {
                    responseMimeType: "application/json",
                    responseSchema: rubricSchema
                }
            });

            if (!response.text) {
                throw new Error("La IA no generó la rúbrica.");
            }
            
            generatedRubricData = JSON.parse(response.text);
            rubricaEvaluacionContainer.innerHTML = createRubricHtml(generatedRubricData);
        } catch (error: any) {
            console.error("Error generando rúbrica:", error);
            rubricaEvaluacionContainer.innerHTML = `<p class="text-red-500">Error al generar rúbrica: ${error.message}</p>`;
            generatedRubricData = null;
        }
    };

    const generateMultigradeRubric = async (): Promise<void> => {
        try {
            const nombreSecuencia = temaUnidadInput.value;
            const competencias = multigradeTextareas.mgCompetencias.value;
            const indicadores = multigradeTextareas.mgIndicadoresLogro.value;

            if (!nombreSecuencia || !competencias || !indicadores) {
                generatedRubricData = null;
                rubricaEvaluacionContainer.innerHTML = '<p class="text-slate-500">Completa los campos de la secuencia (nombre, competencias, indicadores) para generar la rúbrica.</p>';
                return;
            }

            const prompt = `Como experto en evaluación por competencias para aulas multigrado del sistema educativo Dominicano, crea una rúbrica de evaluación detallada para la secuencia didáctica "${nombreSecuencia}". La rúbrica debe ser flexible para evaluar a estudiantes de diferentes grados.

**Competencias Fundamentales y Específicas de la Secuencia:**
${competencias}

**Indicadores de Logro de la Secuencia:**
${indicadores}

Genera un objeto JSON que represente la rúbrica. El JSON debe tener dos claves principales: "niveles" (un array de strings con tres niveles de desempeño: ["Logrado", "En Proceso", "Iniciado"]) y "criterios" (un array de objetos). Cada objeto en "criterios" debe tener una clave "descripcion" (el texto del criterio, basado en un indicador o competencia) y una clave "descriptores" (un array de objetos, donde cada objeto tiene "nivel" y "detalle" que describe el desempeño esperado para ese nivel, adaptado para un entorno multigrado).`;
            
            const response = await ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: [{ parts: [{ text: prompt }] }],
                config: {
                    responseMimeType: "application/json",
                    responseSchema: rubricSchema
                }
            });

            if (!response.text) {
                throw new Error("La IA no generó la rúbrica multigrado.");
            }
            
            generatedRubricData = JSON.parse(response.text);
            rubricaEvaluacionContainer.innerHTML = createRubricHtml(generatedRubricData);
        } catch (error: any) {
            console.error("Error generando rúbrica multigrado:", error);
            rubricaEvaluacionContainer.innerHTML = `<p class="text-red-500">Error al generar rúbrica multigrado: ${error.message}</p>`;
            generatedRubricData = null;
        }
    };

    const createDailyPlanHtml = (plan: any, planNumber: number): string => {
        if (!plan) return '';

        return `
            <details class="bg-white p-4 rounded-lg shadow" ${planNumber === 0 ? 'open' : ''}>
                <summary class="font-bold text-lg text-blue-700 cursor-pointer">Día de Clase ${planNumber + 1}: ${plan.temaDia}</summary>
                <div class="mt-4 space-y-4 text-sm">
                    <div><p class="font-semibold">Intención Pedagógica del Día:</p><p class="pl-2">${plan.intencion}</p></div>
                    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div><p class="font-semibold">Inicio (15 min):</p><ul class="list-disc pl-6">${plan.inicio.map((item:string) => `<li>${item}</li>`).join('')}</ul></div>
                        <div><p class="font-semibold">Desarrollo (60 min):</p><ul class="list-disc pl-6">${plan.desarrollo.map((item:string) => `<li>${item}</li>`).join('')}</ul></div>
                        <div><p class="font-semibold">Cierre (15 min):</p><ul class="list-disc pl-6">${plan.cierre.map((item:string) => `<li>${item}</li>`).join('')}</ul></div>
                    </div>
                </div>
            </details>
        `;
    };
    
    const createMultigradeDailyPlanHtml = (planData: any, planNumber: number): string => {
        if (!planData) return '';
        const grados = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="multigrado-grados"]:checked')).map(cb => cb.value).join(' y ');

        return `
            <details class="bg-white p-4 rounded-lg shadow" ${planNumber === 0 ? 'open' : ''}>
                <summary class="font-bold text-lg text-blue-700 cursor-pointer">Día de Clase ${planNumber + 1}: ${planData.actividadDeLaSecuencia}</summary>
                <div class="mt-4 space-y-4 text-sm">
                    
                    <table class="w-full text-sm mb-4 text-left">
                        <tbody>
                            <tr><td class="font-bold pr-2 py-1 w-1/4">Centro Educativo:</td><td class="py-1">${centroEducativoInput.value}</td></tr>
                            <tr><td class="font-bold pr-2 py-1">Docente:</td><td class="py-1">${docenteInput.value}</td></tr>
                            <tr><td class="font-bold pr-2 py-1">Asignatura:</td><td class="py-1">${areaSelect.value}</td></tr>
                            <tr><td class="font-bold pr-2 py-1">Sección:</td><td class="py-1">${seccionInput.value}</td></tr>
                            <tr><td class="font-bold pr-2 py-1">Grado:</td><td class="py-1">${grados}</td></tr>
                            <tr><td class="font-bold pr-2 py-1">Duración:</td><td class="py-1">${duracionClaseSelect.value}</td></tr>
                            <tr><td class="font-bold pr-2 py-1">Fecha:</td><td class="py-1"></td></tr>
                            <tr><td class="font-bold pr-2 py-1">Bloque de la secuencia:</td><td class="py-1">${planData.bloqueDeLaSecuencia}</td></tr>
                            <tr><td class="font-bold pr-2 py-1">Secuencia de Aprendizaje:</td><td class="py-1">${temaUnidadInput.value}</td></tr>
                            <tr><td class="font-bold pr-2 py-1">Actividad de la Secuencia:</td><td class="py-1">${planData.actividadDeLaSecuencia}</td></tr>
                        </tbody>
                    </table>

                    <div class="border-t border-slate-200 pt-2 space-y-3">
                        <div><p class="font-bold">Intención Pedagógica del Día:</p><p class="pl-2">${planData.intencionPedagogica}</p></div>
                        <div><p class="font-bold">Contenidos:</p><p class="pl-2">${planData.contenidos.replace(/\n/g, '<br>')}</p></div>
                        <div><p class="font-bold">Competencia Fundamental:</p><p class="pl-2">${planData.competenciaFundamental.replace(/\n/g, '<br>')}</p></div>
                        <div><p class="font-bold">Competencias Específicas:</p><p class="pl-2">${planData.competenciasEspecificas.replace(/\n/g, '<br>')}</p></div>
                        <div><p class="font-bold">Indicadores de logro:</p><p class="pl-2">${planData.indicadoresDeLogro.replace(/\n/g, '<br>')}</p></div>
                        <div><p class="font-bold">Estrategias de enseñanzas y aprendizajes:</p><p class="pl-2">${planData.estrategias.replace(/\n/g, '<br>')}</p></div>
                        <div><p class="font-bold">Recursos:</p><p class="pl-2">${planData.recursos.replace(/\n/g, '<br>')}</p></div>

                        <h4 class="font-bold text-md text-slate-800 pt-2 border-t">Momentos de la Clase</h4>
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div><p class="font-semibold">Inicio (15 min):</p><ul class="list-disc pl-6">${planData.inicio.map((item:string) => `<li>${item}</li>`).join('')}</ul></div>
                            <div><p class="font-semibold">Desarrollo (60 min):</p><ul class="list-disc pl-6">${planData.desarrollo.map((item:string) => `<li>${item}</li>`).join('')}</ul></div>
                            <div><p class="font-semibold">Cierre (15 min):</p><ul class="list-disc pl-6">${planData.cierre.map((item:string) => `<li>${item}</li>`).join('')}</ul></div>
                        </div>
                        
                        <div class="pt-2 border-t space-y-3">
                          <div><p class="font-bold">Tareas para el hogar:</p><p class="pl-2">${planData.tareasParaElHogar.replace(/\n/g, '<br>')}</p></div>
                          <div><p class="font-bold">Actividades de recuperación:</p><p class="pl-2">${planData.actividadesDeRecuperacion.replace(/\n/g, '<br>')}</p></div>
                          <div><p class="font-bold">Actividades complementarias:</p><p class="pl-2">${planData.actividadesComplementarias.replace(/\n/g, '<br>')}</p></div>
                          <div><p class="font-bold">Evaluación de las actividades:</p><p class="pl-2">${planData.evaluacionDeLasActividades.replace(/\n/g, '<br>')}</p></div>
                        </div>
                    </div>
                </div>
            </details>
        `;
    };


    const generateAndDisplayDailyPlans = async (): Promise<void> => {
        generatedDailyPlansData = [];
        generatedDailyPlansRawHtml = null;
        try {
            const dias = parseInt(diasClaseInput.value);
            const duracion = duracionClaseSelect.value;
            const tema = temaUnidadInput.value;
            const nivel = nivelSelect.value;
            const modalidad = document.querySelector<HTMLInputElement>('input[name="modalidad"]:checked')?.value || 'Regular';

            if (isNaN(dias) || dias <= 0) {
                planesDiariosContainer.innerHTML = planesDiariosPlaceholder.outerHTML;
                return;
            }
            
            let prompt = '';
            let dailyPlanSchema;
            
            if (modalidad === 'Multigrado') {
                const checkedGrades = document.querySelectorAll<HTMLInputElement>('input[name="multigrado-grados"]:checked');
                const gradosText = Array.from(checkedGrades).map(cb => cb.value).join(' y ');
                const mgPlanOrganization = multigradePlanOrganizationTextarea.value.trim();
                
                prompt = `Eres un experto en planificación diaria para aulas multigrado del sistema educativo Dominicano, y debes seguir un modelo estricto. Crea planes de clase concisos y directos para ${dias} días.

**Modelo Hermético a Seguir para CADA DÍA:**
Debes generar un array de objetos JSON, uno para cada día de clase. Cada objeto debe contener EXACTAMENTE las siguientes claves, llenadas con contenido conciso, directo y adaptado a un entorno multigrado:
- actividadDeLaSecuencia: El título de la actividad de la secuencia para este día. DEBE incluir el número de la actividad y su nombre si está disponible (ej. 'Actividad 1: Los seres vivos'). Si se asignan varias actividades al día, listarlas (ej. 'Actividad 1: Los seres vivos, Actividad 2: El ciclo del agua').
- bloqueDeLaSecuencia: El **número** del bloque temático de la secuencia al que pertenece la actividad (ej. '1', '3').
- intencionPedagogica: La intención pedagógica específica para la clase de este día.
- contenidos: Lista de contenidos a trabajar, diferenciados por grado si es necesario.
- competenciaFundamental: El texto de la competencia fundamental más relevante.
- competenciasEspecificas: El texto de la(s) competencia(s) específica(s) más relevante(s).
- indicadoresDeLogro: El/los indicador(es) de logro a observar.
- estrategias: Una lista de las estrategias de enseñanza y aprendizaje.
- recursos: Una lista de los recursos necesarios.
- inicio: Array de strings con actividades de inicio (aprox. 15 min).
- desarrollo: Array de strings con actividades de desarrollo (aprox. 60 min).
- cierre: Array de strings con actividades de cierre y reflexión (aprox. 15 min).
- tareasParaElHogar: Tareas para la casa, diferenciadas por grado si es necesario.
- actividadesDeRecuperacion: Actividades de recuperación para estudiantes con dificultades.
- actividadesComplementarias: Actividades de enriquecimiento.
- evaluacionDeLasActividades: Criterios específicos para evaluar las actividades del día.

**Información de la Secuencia Base:**
- **Secuencia de Aprendizaje:** "${temaUnidadInput.value}"
- **Grados:** ${gradosText}
- **Descripción:** ${multigradeTextareas.mgDescripcion.value}
- **Competencias:** ${multigradeTextareas.mgCompetencias.value}
- **Indicadores de Logro Generales:** ${multigradeTextareas.mgIndicadoresLogro.value}
- **Cantidad de Días a Planificar:** ${dias}
- **Duración por Clase:** ${duracion}
- **Instrucciones de Organización (si las hay):** ${mgPlanOrganization || 'Agrupar las actividades de la secuencia de forma lógica y equitativa entre los días de clase. Asigna una o más actividades de la secuencia a cada día.'}

Genera el array JSON completo y bien formado. No incluyas ninguna explicación o texto fuera del array JSON.`;

                dailyPlanSchema = {
                    type: Type.ARRAY,
                    items: {
                        type: Type.OBJECT,
                        properties: {
                            actividadDeLaSecuencia: { type: Type.STRING },
                            bloqueDeLaSecuencia: { type: Type.STRING },
                            intencionPedagogica: { type: Type.STRING },
                            contenidos: { type: Type.STRING },
                            competenciaFundamental: { type: Type.STRING },
                            competenciasEspecificas: { type: Type.STRING },
                            indicadoresDeLogro: { type: Type.STRING },
                            estrategias: { type: Type.STRING },
                            recursos: { type: Type.STRING },
                            inicio: { type: Type.ARRAY, items: { type: Type.STRING } },
                            desarrollo: { type: Type.ARRAY, items: { type: Type.STRING } },
                            cierre: { type: Type.ARRAY, items: { type: Type.STRING } },
                            tareasParaElHogar: { type: Type.STRING },
                            actividadesDeRecuperacion: { type: Type.STRING },
                            actividadesComplementarias: { type: Type.STRING },
                            evaluacionDeLasActividades: { type: Type.STRING }
                        },
                        required: ["actividadDeLaSecuencia", "bloqueDeLaSecuencia", "intencionPedagogica", "contenidos", "competenciaFundamental", "competenciasEspecificas", "indicadoresDeLogro", "estrategias", "recursos", "inicio", "desarrollo", "cierre", "tareasParaElHogar", "actividadesDeRecuperacion", "actividadesComplementarias", "evaluacionDeLasActividades"]
                    }
                };
                 const response = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: [{ parts: [{ text: prompt }] }],
                    config: {
                        responseMimeType: "application/json",
                        responseSchema: dailyPlanSchema
                    }
                });

                if (!response.text) {
                    throw new Error("La IA no generó los planes diarios.");
                }
                generatedDailyPlansData = JSON.parse(response.text);

            } else {
                const modeloPlantillaDiarioContent = modeloPlantillaDiario.innerHTML.trim();
                if (modeloPlantillaDiarioContent) {
                    displayMessage('Usando modelo de plan diario para la generación...', 'info');
                    const instrucciones = modeloPlantillaInstrucciones.value.trim();

                    prompt = `Eres un experto en planificación diaria del currículo Dominicano. Tu misión es generar ${dias} planes de clase diarios, replicando un modelo proporcionado.

**Modelo de Plantilla a seguir ESTRICTAMENTE:**
---INICIO DE LA PLANTILLA---
${modeloPlantillaDiarioContent}
---FIN DE LA PLANTILLA---

**Tarea Principal:**
Utiliza el 'modelo de plantilla' proporcionado arriba como una **plantilla estricta e inalterable**. Debes generar ${dias} planes de clase. Cada uno de ellos debe tener **exactamente la misma estructura y formato** que el modelo, pero envuelto en un contenedor de acordeón.

**Fuente de la Estructura (OBLIGATORIA):**
- El texto del 'modelo de plantilla' proporcionado. No puedes alterar su diseño interno.

**Información para Rellenar el Contenido de los Planes:**
-   **Tema General de la Unidad:** ${tema}
-   **Conceptos Clave a Desarrollar:** ${textareas.conceptos.value}
-   **Procedimientos a Seguir:** ${textareas.procedimientos.value}
-   **Indicadores de Logro a Trabajar:** ${textareas.indicadoresLogro.value}
-   **Guía de Temas por Día (Secuencia):** ${secuenciaDidacticaContent}

**Instrucciones Clave:**
1.  **Genera ${dias} planes completos.** Cada uno debe seguir el modelo.
2.  **Adapta el contenido para cada día.** Asegúrate de que los planes progresen lógicamente, usando la "Guía de Temas por Día" como referencia para distribuir el contenido.
3.  **Instrucciones Adicionales del Usuario:** ${instrucciones || "No se proporcionaron instrucciones adicionales."}

**Formato de Salida OBLIGATORIO:**
- Genera el resultado como un **único bloque de HTML sin etiquetas \`<html>\`, \`<head>\`, o \`<body>\`**.
- Para **CADA** plan diario, DEBES usar la siguiente estructura de acordeón:
  \`\`\`html
  <details class="bg-white p-4 rounded-lg shadow">
      <summary class="font-bold text-lg text-blue-700 cursor-pointer">[TÍTULO DEL DÍA, ej: Día de Clase 1: Los Seres Vivos]</summary>
      <div class="mt-4 space-y-4 text-sm">
          <!--
          AQUÍ DENTRO va el contenido COMPLETO del plan diario,
          replicando EXACTAMENTE la estructura del modelo proporcionado (títulos, tablas, listas, etc.).
          -->
      </div>
  </details>
  \`\`\`
- Asegúrate de extraer o generar un título apropiado para cada día y ponerlo en la etiqueta \`<summary>\`.
- El primer plan (Día 1) debe tener el atributo \`open\` en su etiqueta \`<details>\`. Los demás no. Para hacerlo, modifica el primer tag a \`<details class="bg-white p-4 rounded-lg shadow" open>\`.`;

                    const response = await ai.models.generateContent({
                        model: "gemini-2.5-flash",
                        contents: [{ parts: [{ text: prompt }] }],
                    });

                    if (!response.text) {
                        throw new Error("La IA no generó los planes diarios basados en el modelo.");
                    }
                    
                    generatedDailyPlansRawHtml = response.text.trim();
                    planesDiariosContainer.innerHTML = generatedDailyPlansRawHtml;
                    return; // Exit after custom model generation

                } else {
                    // Original logic for standard generation
                    const conceptos = textareas.conceptos.value;
                    const procedimientos = textareas.procedimientos.value;
                    const indicadores = textareas.indicadoresLogro.value;
                    const grado = gradoSelect.value;
                    prompt = `Como experto en planificación diaria del currículo Dominicano para el nivel ${nivel}, grado ${grado}, y la modalidad ${modalidad}, crea planes de clase concisos y bien estructurados para ${dias} días.

    **Tema General:** ${tema}
    **Duración por clase:** ${duracion}
    **Conceptos Clave:** ${conceptos}
    **Procedimientos:** ${procedimientos}
    **Indicadores de Logro:** ${indicadores}
    **Secuencia General:** ${secuenciaDidacticaContent}

    Genera un array de objetos JSON, uno por cada día. Cada objeto debe tener las siguientes claves: "temaDia" (un título para la clase del día), "intencion" (la intención pedagógica del día), "inicio" (un array de strings con las actividades de inicio), "desarrollo" (un array de strings con las actividades de desarrollo) y "cierre" (un array de strings con las actividades de cierre). La duración de las actividades debe ajustarse a la duración total de la clase.`;

                    dailyPlanSchema = {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                temaDia: { type: Type.STRING },
                                intencion: { type: Type.STRING },
                                inicio: { type: Type.ARRAY, items: { type: Type.STRING } },
                                desarrollo: { type: Type.ARRAY, items: { type: Type.STRING } },
                                cierre: { type: Type.ARRAY, items: { type: Type.STRING } },
                            },
                            required: ["temaDia", "intencion", "inicio", "desarrollo", "cierre"]
                        }
                    };
                     const response = await ai.models.generateContent({
                        model: "gemini-2.5-flash",
                        contents: [{ parts: [{ text: prompt }] }],
                        config: {
                            responseMimeType: "application/json",
                            responseSchema: dailyPlanSchema
                        }
                    });

                    if (!response.text) {
                        throw new Error("La IA no generó los planes diarios.");
                    }
                    generatedDailyPlansData = JSON.parse(response.text);
                }
            }

            if (generatedDailyPlansData.length > 0) {
                let allPlansHtml = '';
                for(let i = 0; i < generatedDailyPlansData.length; i++) {
                    if (modalidad === 'Multigrado') {
                        allPlansHtml += createMultigradeDailyPlanHtml(generatedDailyPlansData[i], i);
                    } else {
                        allPlansHtml += createDailyPlanHtml(generatedDailyPlansData[i], i);
                    }
                }
                planesDiariosContainer.innerHTML = allPlansHtml;
            } else if (!modeloPlantillaDiario.innerHTML.trim()) { // Don't clear if custom model was used
                 planesDiariosContainer.innerHTML = planesDiariosPlaceholder.outerHTML;
            }

        } catch (error: any) {
            console.error("Error generando planes diarios:", error);
            planesDiariosContainer.innerHTML = `<p class="text-red-500">Error al generar planes diarios: ${error.message}</p>`;
            generatedDailyPlansData = [];
        }
    };

    generarBtn.addEventListener('click', async () => {
        isGenerationCancelled = false;
        const temaUnidad = temaUnidadInput.value.trim();
        if (!temaUnidad) {
            displayMessage('Por favor, ingresa el tema de la unidad o secuencia.', 'error');
            return;
        }

        const modalidad = document.querySelector<HTMLInputElement>('input[name="modalidad"]:checked')?.value || 'Regular';
        let gradeConfigs: GradeConfig[] = [];

        if (modalidad === 'Multigrado') {
            const checkedGrados = document.querySelectorAll<HTMLInputElement>('input[name="multigrado-grados"]:checked');
            if (checkedGrados.length === 0) {
                displayMessage('Por favor, selecciona al menos un grado para la modalidad multigrado.', 'error');
                return;
            }
            checkedGrados.forEach(checkbox => {
                gradeConfigs.push({
                    nivel: nivelSelect.value,
                    grado: checkbox.value,
                    area: areaSelect.value, // Assuming same area for all
                });
            });
        } else {
            if (!gradoSelect.value || !areaSelect.value || !nivelSelect.value) {
                displayMessage('Por favor, selecciona nivel, grado y área curricular.', 'error');
                return;
            }
            gradeConfigs.push({
                nivel: nivelSelect.value,
                grado: gradoSelect.value,
                area: areaSelect.value,
            });
        }
        
        // UI updates for generation start
        generarBtn.disabled = true;
        detenerBtn.classList.remove('hidden');
        generarBtn.classList.add('hidden');
        progressContainer.classList.remove('hidden');
        standardContentWrapper.classList.remove('hidden');
        modelBasedContentContainer.classList.add('hidden');

        // Clear previous results
        generatedDailyPlansData = [];
        generatedDailyPlansRawHtml = null;
        generatedUnitPlanRawHtml = null;
        generatedRubricData = null;
        generatedEvaluationPlanData = null;
        planesDiariosContainer.innerHTML = planesDiariosPlaceholder.outerHTML;
        rubricaEvaluacionContainer.innerHTML = '<p class="text-slate-500">Generando...</p>';
        planEvaluacionContainer.innerHTML = '<p class="text-slate-500">Generando...</p>';

        totalSteps = 4;
        currentStep = 0;

        try {
            // Step 1: Generate main plan content
            currentStep++;
            updateProgress((currentStep / totalSteps) * 100, `Paso ${currentStep}/${totalSteps}: Generando plan principal...`);
            
            const diasClase = diasClaseInput.value;

            if (modalidad === 'Multigrado') {
                const multigradeFile = multigradeSequenceUpload.files?.[0];
                if (multigradeFile) {
                    // Using file extraction for multigrade
                    await generatePlanFromFile(multigradeFile, undefined, temaUnidad, gradeConfigs, diasClase, modalidad);
                } else {
                    // Generating multigrade from scratch
                    await generatePlanFromScratch(temaUnidad, gradeConfigs, diasClase, modalidad);
                }
            } else {
                // Regular and Tanda Extendida logic
                const curriculumFile = curriculumUpload.files?.[0];
                const ejesFile = ejesTransversalesUpload.files?.[0];
                if (curriculumFile) {
                    await generatePlanFromFile(curriculumFile, ejesFile, temaUnidad, gradeConfigs, diasClase, modalidad);
                } else {
                    await generatePlanFromScratch(temaUnidad, gradeConfigs, diasClase, modalidad);
                }
            }

            if (isGenerationCancelled) throw new Error("Generación cancelada por el usuario.");
            
            // Step 2: Generate Rubric
            currentStep++;
            updateProgress((currentStep / totalSteps) * 100, `Paso ${currentStep}/${totalSteps}: Elaborando rúbrica...`);
            if (modalidad === 'Multigrado') {
                await generateMultigradeRubric();
            } else {
                await generateAndDisplayRubric();
            }
            if (isGenerationCancelled) throw new Error("Generación cancelada por el usuario.");


            // Step 3: Generate Evaluation Plan
            currentStep++;
            updateProgress((currentStep / totalSteps) * 100, `Paso ${currentStep}/${totalSteps}: Diseñando plan de evaluación...`);
            if (modalidad === 'Multigrado') {
                await generateMultigradeEvaluationPlan();
            } else {
                await generateAndDisplayEvaluationPlan();
            }
            if (isGenerationCancelled) throw new Error("Generación cancelada por el usuario.");

            // Step 4: Generate Daily Plans
            currentStep++;
            updateProgress((currentStep / totalSteps) * 100, `Paso ${currentStep}/${totalSteps}: Creando planes diarios...`);
            await generateAndDisplayDailyPlans();
            if (isGenerationCancelled) throw new Error("Generación cancelada por el usuario.");
            

            updateProgress(100, '¡Plan completo generado con éxito!');
            displayMessage('¡Plan completo generado con éxito!', 'success');
            await delay(1000);
            
        } catch (error: any) {
            console.error('Error en la generación:', error);
            if (error.message !== "Generación cancelada por el usuario.") {
                displayMessage(`Error: ${error.message}`, 'error');
            }
            updateProgress(100, `Error en la generación.`);
        } finally {
            generarBtn.disabled = false;
            detenerBtn.classList.add('hidden');
            generarBtn.classList.remove('hidden');
            await delay(2000);
            progressContainer.classList.add('hidden');
        }
    });

    detenerBtn.addEventListener('click', () => {
        isGenerationCancelled = true;
        displayMessage('Deteniendo la generación...', 'info');
    });

    borrarTodoBtn.addEventListener('click', () => {
        if (confirm('¿Estás seguro de que quieres borrar todos los campos y resultados?')) {
            document.querySelectorAll('input[type="text"], input[type="file"], input[type="number"], textarea').forEach(el => (el as HTMLInputElement | HTMLTextAreaElement).value = '');
            document.querySelectorAll('select').forEach(el => el.selectedIndex = 0);
            document.querySelectorAll<HTMLInputElement>('input[type="radio"]').forEach(el => el.checked = el.value === 'Regular');
            document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(el => el.checked = false);

            
            // Clear generated content
            planesDiariosContainer.innerHTML = planesDiariosPlaceholder.outerHTML;
            rubricaEvaluacionContainer.innerHTML = '<p class="text-slate-500">Se genera automáticamente con el Plan de Unidad...</p>';
            planEvaluacionContainer.innerHTML = '<p class="text-slate-500">Se genera automáticamente después del plan de unidad...</p>';
            modelBasedOutput.innerHTML = '';
            
            // Clear model template editors
            modeloPlantillaConsola.innerHTML = '';
            modeloPlantillaDiario.innerHTML = '';
            modeloPlantillaInstrucciones.value = '';

            // Reset doc upload toggle
            toggleDocsCheckbox.checked = false;
            optionalUploadsContainer.classList.remove('max-h-[1000px]');
            optionalUploadsContainer.classList.add('max-h-0');

            hideImagePreview();
            updateUiForModalidad('Regular');
            updateModelUsageUI();
            
            // Clear analysis console
            analizarSecuenciaBtn.disabled = true;
            analisisConsolaContainer.classList.add('hidden');
            consolaMensajes.innerHTML = '';
            sequenceAnalysisChat = null;
            sequenceFileContent = null;
            
            displayMessage('Formulario limpiado.', 'success');
        }
    });
    
    // --- Word Download Logic ---

    const formatMultigradeContentForWord = (text: string): string => {
        if (!text) return '';
        let formattedText = cleanAIResponse(text);
        // Regex to match lines that start with a grade identifier
        const gradeHeaderRegex = /^(Primer Grado|Segundo Grado|Tercer Grado|Cuarto Grado|Quinto Grado|Sexto Grado|1ro|2do|3ro|4to|5to|6to|1er|2\.do|3\.er)[\s:A-Za-z0-9.,]*/gm;

        let firstMatch = true;
        formattedText = formattedText.replace(gradeHeaderRegex, (match) => {
            const replacement = `<strong>${match.trim()}</strong>`;
            if (firstMatch) {
                firstMatch = false;
                return replacement;
            }
            // For subsequent matches, add a <br> before.
            return `<br>${replacement}`;
        });

        return formattedText.replace(/\n/g, '<br>');
    };

    const createDailyPlanHtmlForWord = (plan: any, planNumber: number): string => `
        <div class="daily-plan-container">
            <h3>Día de Clase ${planNumber + 1}: ${cleanAIResponse(plan.temaDia)}</h3>
            <h4>Intención Pedagógica del Día:</h4>
            <p class="content">${cleanAIResponse(plan.intencion)}</p>
            <h4>Momentos de la Clase</h4>
            <div class="grid">
                <div class="grid-col">
                    <strong>Inicio (15 min):</strong>
                    <ul>${plan.inicio.map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul>
                </div>
                <div class="grid-col">
                    <strong>Desarrollo (60 min):</strong>
                    <ul>${plan.desarrollo.map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul>
                </div>
                <div class="grid-col">
                    <strong>Cierre (15 min):</strong>
                    <ul>${plan.cierre.map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul>
                </div>
            </div>
        </div>
    `;

    const createMultigradeDailyPlanHtmlForWord = (plan: any, planNumber: number): string => {
        const grados = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="multigrado-grados"]:checked')).map(cb => cb.value).join(', ');
        return `
            <div class="daily-plan-container">
                <h3>Plan de Clase Diario: Día ${planNumber + 1}</h3>
                <h4>${cleanAIResponse(plan.actividadDeLaSecuencia)}</h4>
                <table>
                    <tr><td style="width: 30%;"><strong>Centro Educativo:</strong></td><td>${centroEducativoInput.value}</td></tr>
                    <tr><td><strong>Docente:</strong></td><td>${docenteInput.value}</td></tr>
                    <tr><td><strong>Asignatura:</strong></td><td>${areaSelect.value}</td></tr>
                    <tr><td><strong>Sección:</strong></td><td>${seccionInput.value}</td></tr>
                    <tr><td><strong>Grado:</strong></td><td>${grados}</td></tr>
                    <tr><td><strong>Duración:</strong></td><td>${duracionClaseSelect.value}</td></tr>
                    <tr><td><strong>Fecha:</strong></td><td></td></tr>
                    <tr><td><strong>Bloque de la secuencia:</strong></td><td>${cleanAIResponse(plan.bloqueDeLaSecuencia)}</td></tr>
                    <tr><td><strong>Secuencia de Aprendizaje:</strong></td><td>${temaUnidadInput.value}</td></tr>
                </table>
                
                <h4>Intención Pedagógica del Día:</h4><p class="content">${cleanAIResponse(plan.intencionPedagogica)}</p>
                <h4>Contenidos:</h4><div class="content">${formatMultigradeContentForWord(plan.contenidos)}</div>
                <h4>Competencia Fundamental:</h4><div class="content">${boldFundamentalCompetencies(plan.competenciaFundamental)}</div>
                <h4>Competencias Específicas:</h4><div class="content">${formatMultigradeContentForWord(plan.competenciasEspecificas)}</div>
                <h4>Indicadores de logro:</h4><div class="content">${formatMultigradeContentForWord(plan.indicadoresDeLogro)}</div>
                <h4>Estrategias de enseñanzas y aprendizajes:</h4><div class="content">${cleanAIResponse(plan.estrategias).replace(/\n/g, '<br>')}</div>
                <h4>Recursos:</h4><div class="content">${cleanAIResponse(plan.recursos).replace(/\n/g, '<br>')}</div>

                <h4>Momentos de la Clase</h4>
                <div class="grid">
                    <div class="grid-col"><strong>Inicio (15 min):</strong><ul>${plan.inicio.map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul></div>
                    <div class="grid-col"><strong>Desarrollo (60 min):</strong><ul>${plan.desarrollo.map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul></div>
                    <div class="grid-col"><strong>Cierre (15 min):</strong><ul>${plan.cierre.map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul></div>
                </div>

                <h4>Tareas para el hogar:</h4><div class="content">${cleanAIResponse(plan.tareasParaElHogar).replace(/\n/g, '<br>')}</div>
                <h4>Actividades de recuperación:</h4><div class="content">${cleanAIResponse(plan.actividadesDeRecuperacion).replace(/\n/g, '<br>')}</div>
                <h4>Actividades complementarias:</h4><div class="content">${cleanAIResponse(plan.actividadesComplementarias).replace(/\n/g, '<br>')}</div>
                <h4>Evaluación de las actividades:</h4><div class="content">${cleanAIResponse(plan.evaluacionDeLasActividades).replace(/\n/g, '<br>')}</div>
            </div>
        `;
    };

    const boldFundamentalCompetencies = (text: string): string => {
        if (!text) return '';
        const cleanedText = cleanAIResponse(text);
        // Pone en negrita la parte antes del primer dos puntos en cada línea, que suele ser la competencia fundamental.
        // También busca y pone en negrita títulos como "Competencia Fundamental".
        const processedText = cleanedText.replace(/^(.*?):/gm, '<strong>$1:</strong>')
                                         .replace(/^(Competencias? Fundamentales?.*)/gim, '<strong>$1</strong>');
        return processedText.replace(/\n/g, '<br>');
    };

    descargarWordBtn.addEventListener('click', () => {
        try {
            const modalidad = document.querySelector<HTMLInputElement>('input[name="modalidad"]:checked')?.value || 'Regular';
            const tema = temaUnidadInput.value;

            if (!tema) {
                displayMessage('No hay un tema para el plan que descargar.', 'error');
                return;
            }
            
            const format = formatSelect.value;
            const theme = themeSelect.value;
            const selectedFont = fontSelect.value;
            const themeColors: { [key: string]: { primary: string; secondary: string; text: string } } = {
                default: { primary: '#059669', secondary: '#D1FAE5', text: '#065F46' }, // Green
                modern: { primary: '#2563EB', secondary: '#DBEAFE', text: '#1E40AF' }, // Blue
                elegant: { primary: '#7C3AED', secondary: '#EDE9FE', text: '#5B21B6' }, // Purple
                corporate: { primary: '#4B5563', secondary: '#F3F4F6', text: '#1F2937' }, // Gray
                creative: { primary: '#EA580C', secondary: '#FFEDD5', text: '#9A3412' }  // Orange
            };
            const selectedTheme = themeColors[theme] || themeColors['modern'];

            let bodyContent = (modalidad === 'Multigrado') ? `<h1>${tema}</h1>` : `<h1>Planificación Docente: ${tema}</h1>`;
            if (uploadedLogoData) {
                bodyContent = `<div style="text-align:center; margin-bottom: 20px;"><img src="${uploadedLogoData}" alt="Logo" style="width: 150px; height: 150px; object-fit: contain; display: block; margin-left: auto; margin-right: auto;"></div>` + bodyContent;
            }

            bodyContent += `<h2>Información General</h2><table>`;
            bodyContent += `<tr><td style="width: 30%;"><strong>Centro Educativo:</strong></td><td>${centroEducativoInput.value}</td></tr>`;
            bodyContent += `<tr><td><strong>Docente:</strong></td><td>${docenteInput.value}</td></tr>`;
            bodyContent += `<tr><td><strong>Regional y Distrito:</strong></td><td>${regionalDistritoInput.value}</td></tr>`;
            bodyContent += `<tr><td><strong>Sección:</strong></td><td>${seccionInput.value}</td></tr>`;
            bodyContent += `<tr><td><strong>Nivel:</strong></td><td>${nivelSelect.value}</td></tr>`;
            bodyContent += `<tr><td><strong>Área Curricular:</strong></td><td>${areaSelect.value}</td></tr>`;
            if (modalidad !== 'Multigrado') {
                bodyContent += `<tr><td><strong>Grado:</strong></td><td>${gradoSelect.value}</td></tr>`;
            } else {
                 const checkedGrados = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="multigrado-grados"]:checked')).map(cb => cb.value).join(', ');
                 bodyContent += `<tr><td><strong>Grados:</strong></td><td>${checkedGrados}</td></tr>`;
            }
            bodyContent += `<tr><td><strong>Tiempo de ejecución:</strong></td><td>${tiempoNumeroSelect.value} ${tiempoUnidadSelect.value}</td></tr>`;
            bodyContent += `<tr><td><strong>Periodo:</strong></td><td>${periodoSelect.value}</td></tr>`;
            bodyContent += `<tr><td><strong>Modalidad:</strong></td><td>${modalidad}</td></tr>`;
            bodyContent += `</table>`;

            const textareaToHtml = (textarea: HTMLTextAreaElement) => cleanAIResponse(textarea.value).replace(/\n/g, '<br>');

            if (format === 'table') {
                // TABLE FORMAT LOGIC
                if (generatedUnitPlanRawHtml) {
                    bodyContent += `<h2>Plan de Unidad Completo (Basado en Modelo)</h2>`;
                    bodyContent += generatedUnitPlanRawHtml.replace(/\n/g, '<br>');
                } else if (modalidad === 'Multigrado') {
                    bodyContent += `<h2>Componentes de la Secuencia</h2><table>`;
                    const noJustifyKeys = ['mgContenidosConceptuales', 'mgContenidosProcedimentales', 'mgContenidosActitudinales', 'mgIndicadoresLogro', 'mgPapelografo'];
                    for (const key in multigradeTextareas) {
                        const textarea = multigradeTextareas[key as keyof typeof multigradeTextareas];
                        const label = document.querySelector(`label[for="${textarea.id}"]`)?.textContent || key;
                        
                        const fieldsToFormat = ['mgCompetencias', 'mgContenidosConceptuales', 'mgContenidosProcedimentales', 'mgContenidosActitudinales', 'mgIndicadoresLogro'];
                        let contentHtml = fieldsToFormat.includes(key) 
                            ? formatMultigradeContentForWord(textarea.value)
                            : textareaToHtml(textarea);

                        if (noJustifyKeys.includes(key)) {
                            contentHtml = `<div class="no-justify">${contentHtml}</div>`;
                        } else if (key === 'mgDescripcion') {
                            contentHtml = `<div style="font-size: 14pt;">${contentHtml}</div>`;
                        }
                        bodyContent += `<tr><td style="width: 30%;"><strong>${label}</strong></td><td>${contentHtml}</td></tr>`;
                    }
                    bodyContent += `</table>`;
                } else {
                    bodyContent += `<h2>Plan de Unidad</h2><table>`;
                    const sections = {
                        "Situación de Aprendizaje": textareas.situacion,
                        "Ejes Transversales": textareas.ejesTransversales,
                        "Competencias Fundamentales y Específicas": textareas.competenciasCombinadas,
                        "Estrategias de enseñanza y aprendizaje": textareas.estrategias,
                        "Conceptos": textareas.conceptos,
                        "Procedimientos": textareas.procedimientos,
                        "Actitudes y Valores": textareas.valores,
                        "Actividades de Enseñanza": textareas.actividadesEnsenanza,
                        "Actividades de Aprendizaje": textareas.actividadesAprendizaje,
                        "Actividades de Evaluación": textareas.actividadesEvaluacion,
                        "Criterios de Evaluación": textareas.criteriosEvaluacion,
                        "Indicadores de Logro": textareas.indicadoresLogro,
                        "Recursos": textareas.recursos,
                    };
                     const noJustifyLabels = ["Conceptos", "Procedimientos", "Actitudes y Valores", "Indicadores de Logro"];
                    for (const [label, textarea] of Object.entries(sections)) {
                         let contentHtml = (label === 'Competencias Fundamentales y Específicas') ? boldFundamentalCompetencies(textarea.value) : textareaToHtml(textarea);
                         if(noJustifyLabels.includes(label)) {
                           contentHtml = `<div class="no-justify">${contentHtml}</div>`;
                         }
                         bodyContent += `<tr><td style="width: 30%;"><strong>${label}</strong></td><td>${contentHtml}</td></tr>`;
                    }
                    bodyContent += `</table>`;
                }

                if (generatedRubricData) {
                    bodyContent += `<h2 style="page-break-before: always;">Rúbrica de Evaluación</h2>`;
                    bodyContent += rubricaEvaluacionContainer.innerHTML;
                }
    
                if (generatedEvaluationPlanData) {
                    bodyContent += `<h2 style="page-break-before: always;">Plan de Evaluación por Competencias</h2>`;
                    const planData = generatedEvaluationPlanData;
                    const competencia = getPrimeraCompetenciaEspecifica(textareas.competenciasCombinadas.value || multigradeTextareas.mgCompetencias.value);
                    const indicadores = textareas.indicadoresLogro.value || multigradeTextareas.mgIndicadoresLogro.value;
                    const criterios = textareas.criteriosEvaluacion.value || `Basado en los indicadores de logro y las competencias específicas de la secuencia.`;
                    
                    const competenciaFormatted = modalidad === 'Multigrado' ? formatMultigradeContentForWord(competencia) : competencia.replace(/\n/g, '<br>');
                    const indicadoresFormatted = modalidad === 'Multigrado' ? formatMultigradeContentForWord(indicadores) : indicadores.replace(/\n/g, '<br>');
                    
                    const noJustifyEvalLabels = ["Indicador(es) de logro del grado"];

                    const evalFields = {
                        "Competencia específica del grado": `<div class="no-justify">${competenciaFormatted}</div>`,
                        "Tipos de evaluación": "Diagnóstica, Formativa (Retroalimentación), Sumativa.",
                        "Evaluación según los participantes": "Autoevaluación, Coevaluación, Heteroevaluación.",
                        "Retroalimentación": planData.retroalimentacion.replace(/\n/g, '<br>'),
                        "Indicador(es) de logro del grado": `<div class="no-justify">${indicadoresFormatted}</div>`,
                        "Criterio(s) de la competencia específica": criterios.replace(/\n/g, '<br>'),
                        "Aspecto del Indicador": planData.aspectoIndicador.replace(/\n/g, '<br>'),
                        "Evidencias": planData.evidencias.split(',').map((e:string) => `- ${e.trim()}`).join('<br>'),
                        "Ponderación (Puntuación)": planData.ponderacion,
                        "Instrumento(s) anexos": planData.instrumentos
                    };
                    bodyContent += `<table>`;
                     for (const [label, value] of Object.entries(evalFields)) {
                        bodyContent += `<tr><td style="width: 30%;"><strong>${label}</strong></td><td>${value}</td></tr>`;
                     }
                    bodyContent += `</table>`;
                }

                if (generatedDailyPlansData && generatedDailyPlansData.length > 0) {
                    bodyContent += `<h2 style="page-break-before: always;">Planes de Clase Diarios</h2>`;
                    generatedDailyPlansData.forEach((plan, index) => {
                        if (!plan) return;
                        const pageBreakStyle = index > 0 ? 'page-break-before: always;' : '';
                        bodyContent += `<div class="daily-plan-container" style="${pageBreakStyle}"><h3>Día de Clase ${index + 1}: ${modalidad === 'Multigrado' ? cleanAIResponse(plan.actividadDeLaSecuencia) : cleanAIResponse(plan.temaDia)}</h3><table>`;
                        if (modalidad === 'Multigrado') {
                            const grados = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="multigrado-grados"]:checked')).map(cb => cb.value).join(', ');
                             const planFields = {
                                "Centro Educativo": centroEducativoInput.value,
                                "Docente": docenteInput.value,
                                "Asignatura": areaSelect.value,
                                "Sección": seccionInput.value,
                                "Grado": grados,
                                "Duración": duracionClaseSelect.value,
                                "Fecha": "",
                                "Bloque de la secuencia": cleanAIResponse(plan.bloqueDeLaSecuencia),
                                "Secuencia de Aprendizaje": temaUnidadInput.value,
                                "Intención Pedagógica del Día": cleanAIResponse(plan.intencionPedagogica),
                                "Contenidos": `<div class="no-justify">${formatMultigradeContentForWord(plan.contenidos)}</div>`,
                                "Competencia Fundamental": boldFundamentalCompetencies(plan.competenciaFundamental),
                                "Competencias Específicas": `<div class="no-justify">${formatMultigradeContentForWord(plan.competenciasEspecificas)}</div>`,
                                "Indicadores de logro": `<div class="no-justify">${formatMultigradeContentForWord(plan.indicadoresDeLogro)}</div>`,
                                "Estrategias de enseñanzas y aprendizajes": cleanAIResponse(plan.estrategias).replace(/\n/g, '<br>'),
                                "Recursos": cleanAIResponse(plan.recursos).replace(/\n/g, '<br>'),
                                "Inicio (15 min)": `<ul>${(plan.inicio || []).map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul>`,
                                "Desarrollo (60 min)": `<ul>${(plan.desarrollo || []).map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul>`,
                                "Cierre (15 min)": `<ul>${(plan.cierre || []).map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul>`,
                                "Tareas para el hogar": cleanAIResponse(plan.tareasParaElHogar).replace(/\n/g, '<br>'),
                                "Actividades de recuperación": cleanAIResponse(plan.actividadesDeRecuperacion).replace(/\n/g, '<br>'),
                                "Actividades complementarias": cleanAIResponse(plan.actividadesComplementarias).replace(/\n/g, '<br>'),
                                "Evaluación de las actividades": cleanAIResponse(plan.evaluacionDeLasActividades).replace(/\n/g, '<br>')
                             };
                             for (const [label, value] of Object.entries(planFields)) {
                                 bodyContent += `<tr><td style="width: 30%;"><strong>${label}</strong></td><td>${value}</td></tr>`;
                             }
                        } else {
                            bodyContent += `<tr><td style="width: 30%;"><strong>Tema del Día</strong></td><td>${cleanAIResponse(plan.temaDia)}</td></tr>`;
                            bodyContent += `<tr><td><strong>Intención Pedagógica</strong></td><td>${cleanAIResponse(plan.intencion)}</td></tr>`;
                            bodyContent += `<tr><td><strong>Inicio (15 min)</strong></td><td><ul>${(plan.inicio || []).map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul></td></tr>`;
                            bodyContent += `<tr><td><strong>Desarrollo (60 min)</strong></td><td><ul>${(plan.desarrollo || []).map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul></td></tr>`;
                            bodyContent += `<tr><td><strong>Cierre (15 min)</strong></td><td><ul>${(plan.cierre || []).map((item:string) => `<li>${cleanAIResponse(item)}</li>`).join('')}</ul></td></tr>`;
                        }
                        bodyContent += `</table></div>`;
                    });
                } else if (generatedDailyPlansRawHtml) {
                    bodyContent += `<h2 style="page-break-before: always;">Planes de Clase Diarios</h2>`;
                    bodyContent += generatedDailyPlansRawHtml;
                }

            } else {
                // DOCUMENT FORMAT LOGIC
                if (generatedUnitPlanRawHtml) {
                    bodyContent += `<h2>Plan de Unidad Completo (Basado en Modelo)</h2>`;
                    bodyContent += generatedUnitPlanRawHtml.replace(/\n/g, '<br>');
                } else if (modalidad === 'Multigrado') {
                    bodyContent += `<h2>Componentes de la Secuencia</h2>`;
                    const noJustifyKeys = ['mgContenidosConceptuales', 'mgContenidosProcedimentales', 'mgContenidosActitudinales', 'mgIndicadoresLogro', 'mgPapelografo'];
                    for (const key in multigradeTextareas) {
                        const textarea = multigradeTextareas[key as keyof typeof multigradeTextareas];
                        const label = document.querySelector(`label[for="${textarea.id}"]`)?.textContent || key;
                        const fieldsToFormat = ['mgCompetencias', 'mgContenidosConceptuales', 'mgContenidosProcedimentales', 'mgContenidosActitudinales', 'mgIndicadoresLogro'];
                        
                        let contentHtml = fieldsToFormat.includes(key) 
                            ? formatMultigradeContentForWord(textarea.value)
                            : textareaToHtml(textarea);
                        
                        let divClass = 'content';
                        if (noJustifyKeys.includes(key)) {
                            divClass += ' no-justify';
                        }
                        if (key === 'mgDescripcion') {
                            contentHtml = `<div style="font-size: 14pt;">${contentHtml}</div>`;
                        }
                        
                        bodyContent += `<h3>${label}</h3><div class="${divClass}">${contentHtml}</div>`;
                    }
                } else {
                    bodyContent += `<h2>Elementos Clave del Plan</h2>`;
                    bodyContent += `<h3>Situación de Aprendizaje:</h3><div class="content">${textareaToHtml(textareas.situacion)}</div>`;
                    bodyContent += `<h3>Ejes Transversales:</h3><div class="content">${textareaToHtml(textareas.ejesTransversales)}</div>`;
                    bodyContent += `<h3>Competencias Fundamentales y Específicas:</h3><div class="content">${boldFundamentalCompetencies(textareas.competenciasCombinadas.value)}</div>`;
                    
                    bodyContent += `<h2>Contenidos y Estrategias</h2>`;
                    bodyContent += `<h3>Estrategias de enseñanza y aprendizaje:</h3><div class="content">${textareaToHtml(textareas.estrategias)}</div>`;
                    bodyContent += `<h3>Conceptos:</h3><div class="content no-justify">${textareaToHtml(textareas.conceptos)}</div>`;
                    bodyContent += `<h3>Procedimientos:</h3><div class="content no-justify">${textareaToHtml(textareas.procedimientos)}</div>`;
                    bodyContent += `<h3>Actitudes y Valores:</h3><div class="content no-justify">${textareaToHtml(textareas.valores)}</div>`;

                    bodyContent += `<h2>Actividades</h2>`;
                    bodyContent += `<div class="grid">
                        <div class="grid-col"><h3>De Enseñanza:</h3><div class="content">${textareaToHtml(textareas.actividadesEnsenanza)}</div></div>
                        <div class="grid-col"><h3>De Aprendizaje:</h3><div class="content">${textareaToHtml(textareas.actividadesAprendizaje)}</div></div>
                        <div class="grid-col"><h3>De Evaluación:</h3><div class="content">${textareaToHtml(textareas.actividadesEvaluacion)}</div></div>
                    </div>`;

                    bodyContent += `<h2>Evaluación y Recursos</h2>`;
                    bodyContent += `<h3>Criterios de Evaluación:</h3><div class="content">${textareaToHtml(textareas.criteriosEvaluacion)}</div>`;
                    bodyContent += `<h3>Indicadores de Logro:</h3><div class="content no-justify">${textareaToHtml(textareas.indicadoresLogro)}</div>`;
                    bodyContent += `<h3>Recursos:</h3><div class="content">${textareaToHtml(textareas.recursos)}</div>`;
                }

                if (generatedRubricData) {
                    bodyContent += `<h2 style="page-break-before: always;">Rúbrica de Evaluación</h2>`;
                    bodyContent += rubricaEvaluacionContainer.innerHTML;
                }

                if (generatedEvaluationPlanData) {
                    bodyContent += `<h2 style="page-break-before: always;">Plan de Evaluación por Competencias</h2>`;
                    const styledEvalPlanHtml = planEvaluacionContainer.innerHTML.replace(
                        '<h3 class="text-lg font-bold text-center text-blue-700 mb-2">',
                        '<h3 class="text-lg font-bold text-center text-blue-700 mb-2" style="font-size: 14pt;">'
                    ).replace(
                        '<table class="w-full text-sm mb-4 text-left">', 
                        '<table class="w-full text-sm mb-4 text-left" style="font-size: 12pt;">'
                    );
                    bodyContent += styledEvalPlanHtml;
                }

                if (generatedDailyPlansData && generatedDailyPlansData.length > 0) {
                    bodyContent += `<h2 style="page-break-before: always;">Planes de Clase Diarios</h2>`;
                    generatedDailyPlansData.forEach((plan, index) => {
                         if (!plan) return;
                         const planHtml = (modalidad === 'Multigrado') 
                            ? createMultigradeDailyPlanHtmlForWord(plan, index)
                            : createDailyPlanHtmlForWord(plan, index);
                        const pageBreakStyle = index > 0 ? ' style="page-break-before: always;"' : '';
                        const planHtmlWithBreak = planHtml.replace('<div class="daily-plan-container">', `<div class="daily-plan-container"${pageBreakStyle}>`);
                        bodyContent += planHtmlWithBreak;
                    });
                } else if (generatedDailyPlansRawHtml) {
                    bodyContent += `<h2 style="page-break-before: always;">Planes de Clase Diarios</h2>`;
                    bodyContent += generatedDailyPlansRawHtml;
                }
            }


            const header = `
                <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
                <head><meta charset='utf-8'><title>${tema}</title>
                <style>
                    body { font-family: ${selectedFont}; font-size: 12pt; line-height: 1.5; color: #333; }
                    h1, h2, h3, h4 { color: ${selectedTheme.primary}; font-weight: bold; font-family: ${selectedFont}; text-align: left; }
                    h1 { font-size: 24pt; text-align: center; margin-bottom: 20px; }
                    h2 { font-size: 18pt; border-bottom: 2px solid ${selectedTheme.primary}; padding-bottom: 5px; margin-top: 25px; margin-bottom: 15px; page-break-after: avoid; }
                    h3 { font-size: 14pt; color: ${selectedTheme.text}; border-left: 4px solid ${selectedTheme.primary}; padding-left: 10px; margin-top: 20px; margin-bottom: 10px; page-break-after: avoid; }
                    h4 { font-size: 12pt; color: ${selectedTheme.text}; margin-top: 15px; margin-bottom: 5px; font-weight: bold; }
                    table { border-collapse: collapse; width: 100%; margin-bottom: 15px; font-size: 10pt; page-break-inside: avoid; text-align: left; }
                    th, td { border: 1px solid #ccc; padding: 8px; text-align: left; vertical-align: top; }
                    th { background-color: ${selectedTheme.secondary}; color: ${selectedTheme.text}; font-weight: bold; }
                    td strong { color: ${selectedTheme.text}; }
                    ul { margin-top: 5px; margin-bottom: 5px; }
                    .content { padding: 0 15px; margin-bottom: 15px; text-align: justify; }
                    .grid { display: table; width: 100%; border-spacing: 10px 0; }
                    .grid-col { display: table-cell; width: 33.3%; vertical-align: top; padding-right: 10px; }
                    .daily-plan-container { border: 1px solid #ddd; padding: 15px; margin-top: 20px; margin-bottom: 20px; background-color: #fcfcfc; page-break-inside: avoid; }
                    .whitespace-pre-wrap { white-space: pre-wrap; font-family: 'Courier New', Courier, monospace; }
                    .no-justify { text-align: left; }
                    @page WordSection1 { size: 8.5in 11.0in; margin: 1.0in 1.0in 1.0in 1.0in; }
                    div.WordSection1 { page: WordSection1; }
                </style>
                </head>
                <body><div class="WordSection1">
            `;
            const footer = '</div></body></html>';

            const fullHtml = header + bodyContent + footer;
            const blob = new Blob([fullHtml], { type: 'application/msword;charset=utf-8' });
            window.saveAs(blob, `Plan de Unidad - ${tema}.doc`);
            displayMessage('Descarga iniciada.', 'success');

        } catch (error: any) {
            console.error('Error al generar el documento de Word:', error);
            displayMessage(`Error al generar el documento: ${error.message}`, 'error');
        }
    });

    // --- Saved Plans Logic ---

    const getFormValues = (): Omit<SavedPlan, 'id' | 'timestamp'> => {
        const modalidad = document.querySelector<HTMLInputElement>('input[name="modalidad"]:checked')?.value || 'Regular';
        let multigradeGrados: string[] | undefined = undefined;
        if (modalidad === 'Multigrado') {
            multigradeGrados = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="multigrado-grados"]:checked')).map(cb => cb.value);
        }

        return {
            centroEducativo: centroEducativoInput.value,
            docente: docenteInput.value,
            regionalDistrito: regionalDistritoInput.value,
            seccion: seccionInput.value,
            nivel: nivelSelect.value,
            area: areaSelect.value,
            grado: gradoSelect.value,
            tiempoNumero: tiempoNumeroSelect.value,
            tiempoUnidad: tiempoUnidadSelect.value,
            periodo: periodoSelect.value,
            modalidad,
            multigradeGrados,
            multigradePlanOrganization: multigradePlanOrganizationTextarea.value,
            temaUnidad: temaUnidadInput.value,
            metodologia: metodologiaTextarea.value,
            diasClase: diasClaseInput.value,
            duracionClase: duracionClaseSelect.value,
            situacion: textareas.situacion.value,
            ejesTransversales: textareas.ejesTransversales.value,
            competenciasCombinadas: textareas.competenciasCombinadas.value,
            estrategias: textareas.estrategias.value,
            conceptos: textareas.conceptos.value,
            procedimientos: textareas.procedimientos.value,
            valores: textareas.valores.value,
            actividadesEnsenanza: textareas.actividadesEnsenanza.value,
            actividadesAprendizaje: textareas.actividadesAprendizaje.value,
            actividadesEvaluacion: textareas.actividadesEvaluacion.value,
            criteriosEvaluacion: textareas.criteriosEvaluacion.value,
            indicadoresLogro: textareas.indicadoresLogro.value,
            recursos: textareas.recursos.value,
            mgDescripcion: multigradeTextareas.mgDescripcion.value,
            mgCantidadActividades: multigradeTextareas.mgCantidadActividades.value,
            mgBloques: multigradeTextareas.mgBloques.value,
            mgCompetencias: multigradeTextareas.mgCompetencias.value,
            mgContenidosConceptuales: multigradeTextareas.mgContenidosConceptuales.value,
            mgContenidosProcedimentales: multigradeTextareas.mgContenidosProcedimentales.value,
            mgContenidosActitudinales: multigradeTextareas.mgContenidosActitudinales.value,
            mgSituacionAprendizaje: multigradeTextareas.mgSituacionAprendizaje.value,
            mgIndicadoresLogro: multigradeTextareas.mgIndicadoresLogro.value,
            mgPapelografo: multigradeTextareas.mgPapelografo.value,
            modeloPlanUnidadHtml: modeloPlantillaConsola.innerHTML,
            modeloPlanDiarioHtml: modeloPlantillaDiario.innerHTML,
            rubricaEvaluacionJson: JSON.stringify(generatedRubricData),
            planEvaluacionJson: JSON.stringify(generatedEvaluationPlanData),
            dailyPlansJson: JSON.stringify(generatedDailyPlansData),
            dailyPlansRawHtml: generatedDailyPlansRawHtml || undefined
        };
    }

    const setFormValues = (plan: SavedPlan) => {
        centroEducativoInput.value = plan.centroEducativo;
        docenteInput.value = plan.docente;
        regionalDistritoInput.value = plan.regionalDistrito;
        seccionInput.value = plan.seccion;
        nivelSelect.value = plan.nivel;
        
        // Populate and set area/grade
        populateNivelOptions(); // This will fill the dropdowns
        areaSelect.value = plan.area;
        gradoSelect.value = plan.grado;

        tiempoNumeroSelect.value = plan.tiempoNumero;
        tiempoUnidadSelect.value = plan.tiempoUnidad;
        periodoSelect.value = plan.periodo;
        
        const radioToSelect = document.querySelector<HTMLInputElement>(`input[name="modalidad"][value="${plan.modalidad}"]`);
        if(radioToSelect) radioToSelect.checked = true;
        updateUiForModalidad(plan.modalidad);

        if (plan.modalidad === 'Multigrado' && plan.multigradeGrados) {
             document.querySelectorAll<HTMLInputElement>('input[name="multigrado-grados"]').forEach(cb => {
                cb.checked = plan.multigradeGrados?.includes(cb.value) ?? false;
            });
        }
        multigradePlanOrganizationTextarea.value = plan.multigradePlanOrganization || '';

        temaUnidadInput.value = plan.temaUnidad;
        metodologiaTextarea.value = plan.metodologia;
        diasClaseInput.value = plan.diasClase;
        duracionClaseSelect.value = plan.duracionClase;
        
        textareas.situacion.value = plan.situacion;
        textareas.ejesTransversales.value = plan.ejesTransversales;
        textareas.competenciasCombinadas.value = plan.competenciasCombinadas;
        textareas.estrategias.value = plan.estrategias;
        textareas.conceptos.value = plan.conceptos;
        textareas.procedimientos.value = plan.procedimientos;
        textareas.valores.value = plan.valores;
        textareas.actividadesEnsenanza.value = plan.actividadesEnsenanza;
        textareas.actividadesAprendizaje.value = plan.actividadesAprendizaje;
        textareas.actividadesEvaluacion.value = plan.actividadesEvaluacion;
        textareas.criteriosEvaluacion.value = plan.criteriosEvaluacion;
        textareas.indicadoresLogro.value = plan.indicadoresLogro;
        textareas.recursos.value = plan.recursos;

        multigradeTextareas.mgDescripcion.value = plan.mgDescripcion;
        multigradeTextareas.mgCantidadActividades.value = plan.mgCantidadActividades;
        multigradeTextareas.mgBloques.value = plan.mgBloques;
        multigradeTextareas.mgCompetencias.value = plan.mgCompetencias;
        multigradeTextareas.mgContenidosConceptuales.value = plan.mgContenidosConceptuales;
        multigradeTextareas.mgContenidosProcedimentales.value = plan.mgContenidosProcedimentales;
        multigradeTextareas.mgContenidosActitudinales.value = plan.mgContenidosActitudinales;
        multigradeTextareas.mgSituacionAprendizaje.value = plan.mgSituacionAprendizaje;
        multigradeTextareas.mgIndicadoresLogro.value = plan.mgIndicadoresLogro;
        multigradeTextareas.mgPapelografo.value = plan.mgPapelografo;

        modeloPlantillaConsola.innerHTML = plan.modeloPlanUnidadHtml || '';
        modeloPlantillaDiario.innerHTML = plan.modeloPlanDiarioHtml || '';
        
        // Restore generated content
        try {
            generatedRubricData = plan.rubricaEvaluacionJson ? JSON.parse(plan.rubricaEvaluacionJson) : null;
            rubricaEvaluacionContainer.innerHTML = createRubricHtml(generatedRubricData);
        } catch (e) {
            console.error("Failed to parse rubric JSON", e);
            generatedRubricData = null;
        }

        try {
            generatedEvaluationPlanData = plan.planEvaluacionJson ? JSON.parse(plan.planEvaluacionJson) : null;
            planEvaluacionContainer.innerHTML = createEvaluationPlanHtml(generatedEvaluationPlanData, plan.nivel, plan.modalidad === 'Multigrado' ? (plan.multigradeGrados || []).join(' y ') : plan.grado, plan.modalidad);
        } catch (e) {
            console.error("Failed to parse evaluation plan JSON", e);
            generatedEvaluationPlanData = null;
        }
        
        if (plan.dailyPlansRawHtml) {
            generatedDailyPlansRawHtml = plan.dailyPlansRawHtml;
            generatedDailyPlansData = [];
            planesDiariosContainer.innerHTML = generatedDailyPlansRawHtml;
        } else {
            try {
                generatedDailyPlansData = plan.dailyPlansJson ? JSON.parse(plan.dailyPlansJson) : [];
            } catch (e) {
                console.error("Failed to parse daily plans JSON", e);
                generatedDailyPlansData = [];
            }
            generatedDailyPlansRawHtml = null;
            let allPlansHtml = '';
            for(let i = 0; i < generatedDailyPlansData.length; i++) {
                 if (plan.modalidad === 'Multigrado') {
                    allPlansHtml += createMultigradeDailyPlanHtml(generatedDailyPlansData[i], i);
                } else {
                    allPlansHtml += createDailyPlanHtml(generatedDailyPlansData[i], i);
                }
            }
            planesDiariosContainer.innerHTML = allPlansHtml || planesDiariosPlaceholder.outerHTML;
        }
    }

    const saveCurrentPlan = () => {
        const tema = temaUnidadInput.value.trim();
        if (!tema) {
            displayMessage('Por favor, ingresa un tema para poder guardar el plan.', 'error');
            return;
        }

        const plans = getPlansFromStorage();
        const newPlan: SavedPlan = {
            id: tema, // Use tema as a simple ID
            timestamp: Date.now(),
            ...getFormValues()
        };

        // Remove existing plan with same ID to avoid duplicates
        const updatedPlans = plans.filter(p => p.id !== newPlan.id);
        updatedPlans.unshift(newPlan); // Add new plan to the top

        localStorage.setItem('savedAiPlans', JSON.stringify(updatedPlans));
        displayMessage(`Plan '${tema}' guardado con éxito.`, 'success');
        renderSavedPlans();
    };

    const getPlansFromStorage = (): SavedPlan[] => {
        const plansJson = localStorage.getItem('savedAiPlans');
        return plansJson ? JSON.parse(plansJson) : [];
    };

    const renderSavedPlans = () => {
        const plans = getPlansFromStorage();
        planesGuardadosLista.innerHTML = ''; // Clear current list

        if (plans.length === 0) {
            planesGuardadosLista.appendChild(noPlanesMsg);
            return;
        }

        noPlanesMsg.remove();
        plans.forEach(plan => {
            const planElement = (planGuardadoTemplate.content.cloneNode(true) as HTMLElement).firstElementChild;
            if (!planElement) return;

            (planElement.querySelector('.plan-title') as HTMLElement).textContent = plan.id;
            (planElement.querySelector('.plan-date') as HTMLElement).textContent = new Date(plan.timestamp).toLocaleDateString();

            (planElement.querySelector('.load-btn') as HTMLButtonElement).addEventListener('click', () => loadPlan(plan.id));
            (planElement.querySelector('.delete-btn') as HTMLButtonElement).addEventListener('click', () => deletePlan(plan.id));

            planesGuardadosLista.appendChild(planElement);
        });
    };

    const loadPlan = (id: string) => {
        if (!confirm('¿Cargar este plan? Se sobrescribirán los datos actuales del formulario.')) return;

        const plans = getPlansFromStorage();
        const planToLoad = plans.find(p => p.id === id);

        if (planToLoad) {
            try {
                setFormValues(planToLoad);
                displayMessage(`Plan '${id}' cargado.`, 'success');
                window.scrollTo(0, 0); // Scroll to top
            } catch (error: any) {
                displayMessage(`Error al cargar el plan: ${error.message}`, 'error');
                console.error("Error loading plan:", error);
            }
        } else {
            displayMessage(`No se encontró el plan con el ID '${id}'.`, 'error');
        }
    };

    const deletePlan = (id: string) => {
        if (!confirm(`¿Estás seguro de que quieres eliminar el plan '${id}'?`)) return;

        let plans = getPlansFromStorage();
        plans = plans.filter(p => p.id !== id);
        localStorage.setItem('savedAiPlans', JSON.stringify(plans));
        displayMessage(`Plan '${id}' eliminado.`, 'success');
        renderSavedPlans();
    };

    guardarPlanBtn.addEventListener('click', saveCurrentPlan);
    renderSavedPlans(); // Initial render on page load

    // --- Sequence Analysis Chat Logic ---
    const appendMessageToConsole = (html: string, sender: 'user' | 'ai') => {
        const messageWrapper = document.createElement('div');
        const messageClass = sender === 'user' ? 'mensaje-usuario' : 'mensaje-ai';
        messageWrapper.classList.add('flex', 'items-start', 'gap-2.5', messageClass);

        if (sender === 'user') {
            messageWrapper.classList.add('justify-end');
            messageWrapper.innerHTML = `
                <div class="bg-blue-600 text-white p-3 rounded-xl max-w-xs md:max-w-md">
                    ${html}
                </div>
                <div class="text-slate-600 text-xl"><i class="fas fa-user-circle"></i></div>
            `;
        } else { // AI
            messageWrapper.innerHTML = `
                <div class="text-indigo-500 text-xl"><i class="fas fa-robot"></i></div>
                <div class="bg-slate-200 text-slate-800 p-3 rounded-xl max-w-xs md:max-w-md">
                    ${html}
                </div>
            `;
        }
        consolaMensajes.appendChild(messageWrapper);
        consolaMensajes.scrollTop = consolaMensajes.scrollHeight;
    };

    multigradeSequenceUpload.addEventListener('change', async () => {
        const file = multigradeSequenceUpload.files?.[0];
        if (file) {
            try {
                const base64Data = await readFileAsBase64(file);
                sequenceFileContent = { mimeType: file.type, data: base64Data };
                analizarSecuenciaBtn.disabled = false;
                analisisConsolaContainer.classList.add('hidden');
                consolaMensajes.innerHTML = '';
                sequenceAnalysisChat = null;
            } catch (error) {
                displayMessage('Error al leer el archivo de secuencia.', 'error');
                sequenceFileContent = null;
                analizarSecuenciaBtn.disabled = true;
            }
        } else {
            sequenceFileContent = null;
            analizarSecuenciaBtn.disabled = true;
            analisisConsolaContainer.classList.add('hidden');
        }
    });

    analizarSecuenciaBtn.addEventListener('click', async () => {
        if (!sequenceFileContent) {
            displayMessage('Por favor, sube un documento de secuencia primero.', 'error');
            return;
        }

        analizarBtnText.parentElement?.classList.add('hidden');
        analizarBtnSpinner.classList.remove('hidden');
        analizarSecuenciaBtn.disabled = true;
        analisisConsolaContainer.classList.remove('hidden');
        consolaMensajes.innerHTML = '';

        try {
            const filePart = { inlineData: sequenceFileContent };
            const prompt = `Eres un asistente experto en el currículo educativo Dominicano. Has recibido un documento de secuencia didáctica. Analízalo completamente y presenta un resumen inicial conciso y amigable para el docente. En tu resumen, incluye el título de la secuencia, el número total de actividades que encontraste, y los bloques o temas principales que la componen. Termina tu mensaje inicial invitando al docente a hacerte preguntas específicas sobre cómo organizar la secuencia.`;
            
            appendMessageToConsole('<p class="animate-pulse">Analizando el documento...</p>', 'ai');

            sequenceAnalysisChat = ai.chats.create({ model: 'gemini-2.5-flash' });

            const result = await sequenceAnalysisChat.sendMessage({
                message: prompt,
                history: [{ role: 'user', parts: [filePart] }]
            });

            consolaMensajes.innerHTML = '';
            let responseText = result.text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
            appendMessageToConsole(responseText, 'ai');

        } catch (error: any) {
            console.error('Error analyzing sequence:', error);
            displayMessage('Hubo un error al analizar el documento con la IA.', 'error');
            appendMessageToConsole('<p class="text-red-500">Lo siento, no pude analizar el documento. Por favor, intenta de nuevo.</p>', 'ai');
        } finally {
            analizarBtnText.parentElement?.classList.remove('hidden');
            analizarBtnSpinner.classList.add('hidden');
        }
    });
    
    const handleSendConsoleMessage = async () => {
        const userInput = consolaInput.value.trim();
        if (!userInput || !sequenceAnalysisChat) return;

        const sanitizedInput = userInput.replace(/</g, "&lt;").replace(/>/g, "&gt;");
        consolaInput.value = '';
        consolaInput.style.height = 'auto';
        appendMessageToConsole(sanitizedInput, 'user');
        
        const thinkingIndicator = document.createElement('div');
        thinkingIndicator.innerHTML = '<div class="flex items-center gap-2"><div class="w-2 h-2 bg-slate-400 rounded-full animate-pulse"></div><div class="w-2 h-2 bg-slate-400 rounded-full animate-pulse delay-75"></div><div class="w-2 h-2 bg-slate-400 rounded-full animate-pulse delay-150"></div></div>';
        appendMessageToConsole(thinkingIndicator.innerHTML, 'ai');

        try {
            const result = await sequenceAnalysisChat.sendMessage({ message: userInput });
            consolaMensajes.removeChild(consolaMensajes.lastChild!);
            let responseText = result.text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
            appendMessageToConsole(responseText, 'ai');
        } catch (error: any) {
            console.error('Error in chat:', error);
            consolaMensajes.removeChild(consolaMensajes.lastChild!);
            appendMessageToConsole('<p class="text-red-500">Ocurrió un error. Intenta de nuevo.</p>', 'ai');
        }
    };

    consolaSendBtn.addEventListener('click', handleSendConsoleMessage);
    consolaInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSendConsoleMessage();
        }
    });

    consolaInput.addEventListener('input', () => {
        consolaInput.style.height = 'auto';
        const newHeight = Math.min(120, consolaInput.scrollHeight); // Max height of 120px
        consolaInput.style.height = `${newHeight}px`;
    });

});